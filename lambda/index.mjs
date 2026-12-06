import { createFlowId, createPlaybackId, emitAnalytics } from "./analytics.mjs";

import { catalogFailureReason, createCatalogReader, SHARED_BACKGROUND_IMAGE } from "./catalog.mjs";
import { playAudio, enqueueAudio, emptyResponse, stopAudio, audioMetadata } from "./audio-player.mjs";
import { createSeed, seedFromToken, selectStory, sessionTracks, shuffledTracks } from "./selection.mjs";
import { legacyNextTrack, legacyRemainingAfter } from "./legacy-playback.mjs";
import { decodeToken, encodeToken } from "./playback-session.mjs";
import { createS3AudioUrlProvider } from "./audio-access.mjs";

let s3AudioUrl;
const getS3AudioUrl = (asset) => (s3AudioUrl ??= createS3AudioUrlProvider())(asset);
const readCatalog = createCatalogReader();

export const createHandler = ({
  getAudioUrl = getS3AudioUrl, getCatalog = readCatalog, legacyRevision = process.env.LEGACY_CATALOG_REVISION, now = () => new Date()
} = {}) => async (event) => {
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

  const metadata = (asset, step) => audioMetadata(asset, SHARED_BACKGROUND_IMAGE, step);

  const getContextTokenData = () => decodeToken(event?.context?.AudioPlayer?.token);

  const emit = (eventName, options = {}) => {
    emitAnalytics(event, eventName, options);
  };

  const resolveAudioUrl = async (asset, tokenData) => {
    try {
      return await getAudioUrl(asset);
    } catch {
      emit("playback_failed", {
        tokenData,
        metadata: { errorType: "URL_SIGNING_FAILED" }
      });
      return null;
    }
  };

  const useCatalog = async (revision, mode, source) => {
    try {
      return await getCatalog(revision, mode);
    } catch (error) {
      emit("catalog_unavailable", {
        source,
        metadata: {
          catalogPhase: revision ? "pinned" : error?.catalogPhase,
          catalogReason: catalogFailureReason(error)
        }
      });
      return null;
    }
  };

  const start = async (mode, { silent = false, source = "voice", triggerIntent = null } = {}) => {
    const view = await useCatalog(undefined, mode, source);
    if (!view) return emptyResponse();

    const seed = createSeed();
    const first = mode === "story" ? selectStory(view, now()) : shuffledTracks(view.music, seed)[0];
    if (!first) return emptyResponse();
    const tokenData = {
      v: 2,
      rev: view.revision,
      seed,
      mode,
      sequenceType: mode === "story" ? "story_plus_song" : "music_only",
      source,
      flowId: createFlowId(),
      playbackId: createPlaybackId(),
      trackIndex: 1,
      ...(mode === "story" ? { storyId: first.id, step: "cuento" } : { trackId: first.id })
    };

    const url = await resolveAudioUrl(first, tokenData);
    if (!url) return emptyResponse();
    emit(`${mode}_flow_started`, { tokenData, status: "started", metadata: { triggerIntent } });
    emit(`${mode}_started`, { tokenData, status: "directive_sent", metadata: { triggerIntent } });
    const prompt = mode === "story" ? "Me encanta. Que empiece el cuento." : "Perfecto. Empieza la música.";
    return playAudio(url, encodeToken(tokenData), silent ? null : prompt, metadata(first, tokenData.step));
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
      return start("music", { silent: fromWidget, source, triggerIntent: intentName });
    }

    if (intentName === "PlayStoryIntent") {
      emit("choice_selected", { source, surface, choice: "story", status: "recognized" });
      return start("story", { silent: fromWidget, source, triggerIntent: intentName });
    }

    if (intentName === "ElegirAudioIntent") {
      const tipo = normalize(slotTipo);
      if (tipo.includes("musi")) {
        emit("choice_selected", { source, surface, choice: "music", status: "recognized" });
        return start("music", { silent: false, source, triggerIntent: intentName });
      }
      if (tipo.includes("cuento") || tipo.includes("relato") || tipo.includes("historia")) {
        emit("choice_selected", { source, surface, choice: "story", status: "recognized" });
        return start("story", { silent: false, source, triggerIntent: intentName });
      }

      emit("choice_selected", { source, surface, choice: "unknown", status: "unrecognized" });
      return speak("Lo siento, no te entendí. ¿Prefieres cuento o música?", false);
    }

    return fromWidget ? emptyResponse() : speak("Lo siento, no te entendí. ¿Prefieres cuento o música?", false);
  };

  if (request.type === "AudioPlayer.PlaybackNearlyFinished") {
    let tokenData = decodeToken(request.token);
    if (!tokenData || tokenData.step === "cancion") return emptyResponse();

    if (legacyRevision && tokenData.v === undefined) {
      const next = legacyNextTrack(tokenData);
      if (!next) return emptyResponse();
      const view = await useCatalog(legacyRevision, undefined, tokenData.source);
      const asset = view?.byId.get(next.trackId);
      if (asset?.kind !== "musica") return emptyResponse();
      const state = {
        ...tokenData, ...next, playbackId: seedFromToken(request.token), parentPlaybackId: tokenData.playbackId
      };
      const url = await resolveAudioUrl(asset, state);
      if (!url) return emptyResponse();
      const name = tokenData.mode === "story" ? "story_song_enqueued" : "music_track_enqueued";
      emit(name, { tokenData: state, status: "queued" });
      return enqueueAudio(url, encodeToken(state), request.token, metadata(asset, state.step));
    }

    const view = await useCatalog(tokenData.rev, undefined, tokenData.source);
    if (!view) return emptyResponse();
    if (tokenData.v !== 2) {
      const previous = view.byId.get(tokenData.storyId ?? tokenData.trackId);
      if (!previous || (tokenData.mode === "story" ? previous.kind !== "cuento" : previous.kind !== "musica")) {
        return emptyResponse();
      }
      tokenData = {
        v: 2, rev: view.revision, seed: seedFromToken(request.token),
        mode: tokenData.mode, flowId: tokenData.flowId ?? createFlowId(), playbackId: tokenData.playbackId,
        source: tokenData.source, sequenceType: tokenData.sequenceType, trackIndex: 1,
        ...(tokenData.mode === "story" ? { storyId: previous.id, step: "cuento" } : { firstTrackId: previous.id })
      };
    }
    const tracks = sessionTracks(view.music, tokenData);
    const next = tracks[tokenData.mode === "story" ? 0 : tokenData.trackIndex];
    if (!next) return emptyResponse();

    const nextTokenData = {
      ...tokenData,
      playbackId: seedFromToken(request.token),
      parentPlaybackId: tokenData.playbackId,
      trackId: next.id,
      trackIndex: tokenData.trackIndex + 1,
      ...(tokenData.mode === "story" && { step: "cancion" })
    };

    const url = await resolveAudioUrl(next, nextTokenData);
    if (!url) return emptyResponse();
    const name = tokenData.mode === "story" ? "story_song_enqueued" : "music_track_enqueued";
    emit(name, { tokenData: nextTokenData, status: "queued" });
    return enqueueAudio(url, encodeToken(nextTokenData), request.token, metadata(next, nextTokenData.step));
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
      emit("music_track_completed", { tokenData, status: "completed" });

      if (tokenData.v === 2) {
        const view = await useCatalog(tokenData.rev, undefined, tokenData.source);
        if (view && tokenData.trackIndex === view.music.length) {
          emit("music_flow_completed", { tokenData, status: "completed" });
        }
      } else if (legacyRevision && legacyRemainingAfter(tokenData) <= 0) {
        emit("music_flow_completed", { tokenData, status: "completed" });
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
