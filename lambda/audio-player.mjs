export const playAudio = (url, token, text = null, metadata = null) => {
  const response = {
    directives: [
      {
        type: "AudioPlayer.Play",
        playBehavior: "REPLACE_ALL",
        audioItem: {
          stream: {
            token,
            url,
            offsetInMilliseconds: 0
          },
          ...(metadata ? { metadata } : {})
        }
      }
    ],
    shouldEndSession: true
  };

  if (text) {
    response.outputSpeech = { type: "SSML", ssml: `<speak>${text}</speak>` };
  }

  return {
    version: "1.0",
    response
  };
};

export const enqueueAudio = (url, token, expectedPreviousToken, metadata = null) => ({
  version: "1.0",
  response: {
    directives: [
      {
        type: "AudioPlayer.Play",
        playBehavior: "ENQUEUE",
        audioItem: {
          stream: {
            token,
            url,
            offsetInMilliseconds: 0,
            expectedPreviousToken
          },
          ...(metadata ? { metadata } : {})
        }
      }
    ],
    shouldEndSession: true
  }
});

export const stopAudio = (text = "Hecho.") => ({
  version: "1.0",
  response: {
    outputSpeech: { type: "SSML", ssml: `<speak>${text}</speak>` },
    directives: [{ type: "AudioPlayer.Stop" }],
    shouldEndSession: true
  }
});

export const emptyResponse = () => ({
  version: "1.0",
  response: {
    shouldEndSession: true
  }
});

export const audioMetadata = (asset, background, step) => ({
  title: asset.title,
  subtitle: step === "cuento" ? "Cuento para dormir | Cuentos Luna"
    : step === "cancion" ? "Cierre musical | Cuentos Luna" : "Cuentos Luna",
  art: { sources: [{ url: asset.artUrl }] },
  backgroundImage: { sources: [{ url: background }] }
});
