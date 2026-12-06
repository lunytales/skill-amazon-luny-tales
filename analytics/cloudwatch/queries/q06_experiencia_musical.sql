fields @message
| filter @message like /ANALYTICS_EVENT/
| parse @message /"eventName":"(?<evento>[^"]+)"/
| parse @message /"flowId":"(?<flujo>[^"]+)"/
| filter ispresent(flujo) and evento in ["music_track_playback_started", "music_flow_completed"]
| stats max(if(evento = "music_track_playback_started", 1, 0)) as inicio,
        max(if(evento = "music_flow_completed", 1, 0)) as fin
  by flujo
| filter inicio = 1
| fields "Playlists" as Flujo
| stats sum(inicio) as Iniciadas, sum(fin) as Completadas by Flujo
| display Flujo, Iniciadas, Completadas
