import { createFlowId, createPlaybackId, emitAnalytics } from "./analytics.mjs";

import {
  MUSIC_ART, MUSIC_BY_ID, MUSIC_TRACKS, SHARED_BACKGROUND_IMAGE, STORIES, STORY_BY_ID,
  TARGET_MS, getMusicDurationMs
} from "./catalog.mjs";
import { playAudio, enqueueAudio, emptyResponse, stopAudio } from "./audio-player.mjs";
import { randomItem } from "./selection.mjs";
import { createS3AudioUrlProvider } from "./audio-access.mjs";

let s3AudioUrl;
const getS3AudioUrl = (key) => (s3AudioUrl ??= createS3AudioUrlProvider())(key);

export const createHandler = ({ getAudioUrl = getS3AudioUrl } = {}) => async (event) => {
  const request = event?.request ?? {};

  const normalize = (s) =>
    (s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");

  const getSlotTipoValue = (intent) => {
    const slot = intent?.slots?.tipo;
    if (!slot) return "";

    if (typeof slot.value === "string" && slot.value.trim()) {
      return slot.value;
    }

    const resolution = slot.resolutions?.resolutionsPerAuthority?.find(
      (entry) => entry?.status?.code === "ER_SUCCESS_MATCH" && entry?.values?.[0]?.value?.name
    );

    return resolution?.values?.[0]?.value?.name ?? "";
  };

  const speak = (text, end = false, repromptText = "¿Sigues ahí? Elige: cuento o música.") => ({
    version: "1.0",
    response: {
      outputSpeech: { type: "SSML", ssml: `<speak>${text}</speak>` },
      ...(end
        ? {}
        : { reprompt: { outputSpeech: { type: "SSML", ssml: `<speak>${repromptText}</speak>` } } }),
      shouldEndSession: end
    }
  });

  const buildAudioMetadata = ({ title, subtitle, artUrl }) => ({
    title,
    subtitle,
    art: {
      sources: [{ url: artUrl }]
    },
    backgroundImage: {
      sources: [{ url: SHARED_BACKGROUND_IMAGE }]
    }
  });

  const getStoryMetadata = (story) =>
    buildAudioMetadata({
      title: story.title,
      subtitle: "Cuento para dormir | Cuentos Luna",
      artUrl: story.artUrl
    });

  const getMusicMetadata = (subtitle = "Cuentos Luna") =>
    buildAudioMetadata({
      title: "Música para dormir",
      subtitle,
      artUrl: MUSIC_ART
    });

  const encodeToken = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  const decodeToken = (token) => {
    try {
      if (!token) return null;
      return JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
    } catch {
      return null;
    }
  };

  const getContextTokenData = () => decodeToken(event?.context?.AudioPlayer?.token);

  const emit = (eventName, options = {}) => {
    emitAnalytics(event, eventName, options);
  };

  const resolveAudioUrl = async (asset, tokenData) => {
    try {
      return await getAudioUrl(asset.audioKey);
    } catch {
      emit("playback_failed", {
        tokenData,
        metadata: { errorType: "URL_SIGNING_FAILED" }
      });
      return null;
    }
  };

  const startMusic = async ({ silent = false, source = "voice", triggerIntent = null } = {}) => {
    const first = randomItem(MUSIC_TRACKS);
    const tokenData = {
      mode: "music",
      sequenceType: "music_only",
      source,
      flowId: createFlowId(),
      playbackId: createPlaybackId(),
      trackId: first.id,
      trackIndex: 1,
      remainingMs: TARGET_MS
    };

    const url = await resolveAudioUrl(first, tokenData);
    if (!url) return emptyResponse();

    emit("music_flow_started", {
      tokenData,
      status: "started",
      metadata: { triggerIntent }
    });

    emit("music_started", {
      tokenData,
      status: "directive_sent",
      metadata: { triggerIntent }
    });

    const token = encodeToken(tokenData);
    return playAudio(url, token, silent ? null : "Perfecto. Empieza la música.", getMusicMetadata());
  };

  const startStory = async ({ silent = false, source = "voice", triggerIntent = null } = {}) => {
    const story = randomItem(STORIES);
    const tokenData = {
      mode: "story",
      sequenceType: "story_plus_song",
      source,
      flowId: createFlowId(),
      playbackId: createPlaybackId(),
      storyId: story.id,
      step: "cuento",
      trackIndex: 1
    };

    const url = await resolveAudioUrl(story, tokenData);
    if (!url) return emptyResponse();

    emit("story_flow_started", {
      tokenData,
      status: "started",
      metadata: { triggerIntent }
    });

    emit("story_started", {
      tokenData,
      status: "directive_sent",
      metadata: { triggerIntent }
    });

    const token = encodeToken(tokenData);
    return playAudio(url, token, silent ? null : "Me encanta. Que empiece el cuento.", getStoryMetadata(story));
  };

  const handleIntentByName = (intentName, opts = {}) => {
    const { fromWidget = false, slotTipo = "", surface = null } = opts;
    const source = fromWidget ? "widget" : "voice";

    if (["AMAZON.StopIntent", "AMAZON.CancelIntent", "AMAZON.PauseIntent"].includes(intentName)) {
      const controlType = intentName.replace("AMAZON.", "").replace("Intent", "").toLowerCase();
      emit("playback_control_requested", {
        tokenData: getContextTokenData(),
        source,
        controlType,
        status: "requested",
        stopReason: `user_${controlType}`
      });
      return stopAudio();
    }

    if (intentName === "PlayMusicIntent") {
      emit("choice_selected", { source, surface, choice: "music", status: "recognized" });
      return startMusic({ silent: fromWidget, source, triggerIntent: intentName });
    }

    if (intentName === "PlayStoryIntent") {
      emit("choice_selected", { source, surface, choice: "story", status: "recognized" });
      return startStory({ silent: fromWidget, source, triggerIntent: intentName });
    }

    if (intentName === "ElegirAudioIntent") {
      const tipo = normalize(slotTipo);
      if (tipo.includes("musi")) {
        emit("choice_selected", { source, surface, choice: "music", status: "recognized" });
        return startMusic({ silent: false, source, triggerIntent: intentName });
      }
      if (tipo.includes("cuento") || tipo.includes("relato") || tipo.includes("historia")) {
        emit("choice_selected", { source, surface, choice: "story", status: "recognized" });
        return startStory({ silent: false, source, triggerIntent: intentName });
      }

      emit("choice_selected", { source, surface, choice: "unknown", status: "unrecognized" });
      return speak("Lo siento, no te entendí. ¿Prefieres cuento o música?", false);
    }

    return fromWidget ? emptyResponse() : speak("Lo siento, no te entendí. ¿Prefieres cuento o música?", false);
  };

  if (request.type === "AudioPlayer.PlaybackNearlyFinished") {
    const tokenData = decodeToken(request.token);
    if (!tokenData) return emptyResponse();

    if (tokenData.mode === "story" && tokenData.step === "cuento") {
      const story = STORY_BY_ID.get(tokenData.storyId);
      const song = story ? MUSIC_BY_ID.get(story.songId) : null;
      if (!song) return emptyResponse();

      const nextTokenData = {
        ...tokenData,
        playbackId: createPlaybackId(),
        parentPlaybackId: tokenData.playbackId,
        step: "cancion",
        trackId: song.id,
        trackIndex: 2
      };
      const nextToken = encodeToken(nextTokenData);

      const url = await resolveAudioUrl(song, nextTokenData);
      if (!url) return emptyResponse();

      emit("story_song_enqueued", {
        tokenData: nextTokenData,
        status: "queued"
      });

      return enqueueAudio(url, nextToken, request.token, getMusicMetadata("Cierre musical | Cuentos Luna"));
    }

    if (tokenData.mode === "music") {
      const currentMs = getMusicDurationMs(tokenData.trackId);
      const remainingAfter = (tokenData.remainingMs ?? TARGET_MS) - currentMs;

      if (remainingAfter <= 0) {
        emit("music_flow_nearly_completed", {
          tokenData,
          remainingMs: 0,
          listenedMs: currentMs,
          status: "completion_scheduled"
        });
        return emptyResponse();
      }

      const next = randomItem(MUSIC_TRACKS, tokenData.trackId);
      const nextTokenData = {
        ...tokenData,
        playbackId: createPlaybackId(),
        parentPlaybackId: tokenData.playbackId,
        trackId: next.id,
        trackIndex: (tokenData.trackIndex ?? 1) + 1,
        remainingMs: remainingAfter
      };
      const nextToken = encodeToken(nextTokenData);

      const url = await resolveAudioUrl(next, nextTokenData);
      if (!url) return emptyResponse();

      emit("music_track_enqueued", {
        tokenData: nextTokenData,
        remainingMs: remainingAfter,
        status: "queued"
      });

      return enqueueAudio(url, nextToken, request.token, getMusicMetadata());
    }

    return emptyResponse();
  }

  if (request.type === "AudioPlayer.PlaybackStarted") {
    const tokenData = decodeToken(request.token);
    if (!tokenData) return emptyResponse();

    emit("playback_started", {
      tokenData,
      status: "started"
    });

    if (tokenData.mode === "story" && tokenData.step === "cuento") {
      emit("story_playback_started", { tokenData, status: "started" });
    } else if (tokenData.mode === "story" && tokenData.step === "cancion") {
      emit("story_song_playback_started", { tokenData, status: "started" });
    } else if (tokenData.mode === "music") {
      emit("music_track_playback_started", { tokenData, status: "started" });
    }

    return emptyResponse();
  }

  if (request.type === "AudioPlayer.PlaybackFinished") {
    const tokenData = decodeToken(request.token);
    if (!tokenData) return emptyResponse();

    emit("playback_finished", {
      tokenData,
      status: "completed"
    });

    if (tokenData.mode === "story" && tokenData.step === "cuento") {
      emit("story_completed", {
        tokenData,
        status: "completed"
      });
    } else if (tokenData.mode === "story" && tokenData.step === "cancion") {
      emit("story_song_completed", {
        tokenData,
        status: "completed"
      });
      emit("story_flow_completed", {
        tokenData,
        status: "completed"
      });
    } else if (tokenData.mode === "music") {
      const currentMs = getMusicDurationMs(tokenData.trackId);
      const remainingAfter = (tokenData.remainingMs ?? TARGET_MS) - currentMs;

      emit("music_track_completed", {
        tokenData,
        listenedMs: currentMs,
        remainingMs: Math.max(remainingAfter, 0),
        status: "completed"
      });

      if (remainingAfter <= 0) {
        emit("music_flow_completed", {
          tokenData,
          listenedMs: currentMs,
          remainingMs: 0,
          status: "completed"
        });
      }
    }

    return emptyResponse();
  }

  if (request.type === "AudioPlayer.PlaybackStopped") {
    const tokenData = decodeToken(request.token);
    if (!tokenData) return emptyResponse();

    emit("playback_stopped", {
      tokenData,
      listenedMs: request.offsetInMilliseconds,
      status: "stopped",
      stopReason: "unknown"
    });

    if (tokenData.mode === "story" && tokenData.step === "cuento") {
      emit("story_abandon_candidate", {
        tokenData,
        listenedMs: request.offsetInMilliseconds,
        status: "abandon_candidate",
        stopReason: "unknown"
      });
    } else if (tokenData.mode === "story" && tokenData.step === "cancion") {
      emit("story_song_abandon_candidate", {
        tokenData,
        listenedMs: request.offsetInMilliseconds,
        status: "abandon_candidate",
        stopReason: "unknown"
      });
      emit("story_flow_abandon_candidate", {
        tokenData,
        listenedMs: request.offsetInMilliseconds,
        status: "abandon_candidate",
        stopReason: "unknown"
      });
    } else if (tokenData.mode === "music") {
      emit("music_track_abandon_candidate", {
        tokenData,
        listenedMs: request.offsetInMilliseconds,
        status: "abandon_candidate",
        stopReason: "unknown"
      });
      emit("music_flow_abandon_candidate", {
        tokenData,
        listenedMs: request.offsetInMilliseconds,
        status: "abandon_candidate",
        stopReason: "unknown"
      });
    }

    return emptyResponse();
  }

  if (request.type === "AudioPlayer.PlaybackFailed") {
    const tokenData = decodeToken(request.token);
    emit("playback_failed", {
      tokenData,
      status: "failed",
      stopReason: "playback_failed",
      metadata: {
        errorType: request.error?.type ?? null
      }
    });

    if (tokenData?.mode === "story") {
      emit("story_flow_abandon_candidate", {
        tokenData,
        status: "abandon_candidate",
        stopReason: "playback_failed"
      });
    } else if (tokenData?.mode === "music") {
      emit("music_flow_abandon_candidate", {
        tokenData,
        status: "abandon_candidate",
        stopReason: "playback_failed"
      });
    }

    return emptyResponse();
  }

  if (request.type === "Alexa.Presentation.APL.UserEvent") {
    const action = request.arguments?.[0];
    if (action?.action === "launchIntent" && typeof action.intentName === "string") {
      emit("widget_intent_launch", {
        source: "widget",
        status: "requested",
        metadata: { intentName: action.intentName, surface: action.source ?? null }
      });
      return handleIntentByName(action.intentName, { fromWidget: true, surface: action.source ?? null });
    }
    return emptyResponse();
  }

  if (request.type === "LaunchRequest") {
    emit("skill_opened", {
      source: "voice",
      status: "opened"
    });
    return speak("¡Hola! Soy Luny. ¿Qué te apetece hoy: cuento o música?", false);
  }

  if (request.type === "IntentRequest") {
    const intent = request.intent?.name;
    const slotTipo = getSlotTipoValue(request.intent);

    emit("intent_received", {
      source: "voice",
      status: "received",
      metadata: {
        intentName: intent ?? null,
        slotTipo: slotTipo || null
      }
    });

    return handleIntentByName(intent, { fromWidget: false, slotTipo });
  }

  if (request.type === "SessionEndedRequest") {
    emit("session_ended", {
      source: "voice",
      status: "ended",
      stopReason: request.reason ?? "unknown",
      metadata: {
        reason: request.reason ?? null,
        errorType: request.error?.type ?? null
      }
    });
    return emptyResponse();
  }

  return speak("Lo siento, no te entendí. ¿Prefieres cuento o música?", false);
};

export const handler = createHandler();
