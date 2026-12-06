fields @message
| filter @message like /ANALYTICS_EVENT/
| parse @message /"eventName":"(?<evento>[^"]+)"/
| parse @message /"flowId":"(?<flujo>[^"]+)"/
| parse @message /"choice"\s*:\s*"(?<eleccion>[^"]+)"/
| filter (evento = "choice_selected" and eleccion = "story")
      or (ispresent(flujo) and evento in ["story_started", "story_completed", "story_song_playback_started"])
| fields if(evento = "choice_selected", "elecciones", flujo) as grupo
| stats sum(if(evento = "choice_selected", 1, 0)) as solicitudes,
        max(if(evento = "story_started", 1, 0)) as inicio,
        max(if(evento = "story_completed", 1, 0)) as fin,
        max(if(evento = "story_song_playback_started", 1, 0)) as cancion
  by grupo
| stats sum(solicitudes) as `Solicitados`, sum(inicio) as `Iniciados`,
        sum(inicio * fin) as `Completados`, sum(inicio * fin * cancion) as `Siguieron con canción`
| fields if(`Iniciados` > 0, round(100.0 * `Completados` / `Iniciados`, 2), "N/A") as `Finalización (%)`,
         if(`Completados` > 0, round(100.0 * `Siguieron con canción` / `Completados`, 2), "N/A") as `Continuidad (%)`
| display `Solicitados`, `Iniciados`, `Completados`, `Finalización (%)`, `Siguieron con canción`, `Continuidad (%)`
