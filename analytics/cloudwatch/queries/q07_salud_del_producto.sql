fields @message
| filter @message like /ANALYTICS_EVENT/
| parse @message /"eventName":"(?<evento>[^"]+)"/
| parse @message /"catalogPhase":"(?<fase>[^"]+)"/
| parse @message /"catalogReason":"(?<causa>[^"]+)"/
| parse @message /"errorType":"(?<errorAudio>[^"]+)"/
| parse @message /"source":"(?<fuente>[^"]+)"/
| filter evento in ["catalog_unavailable", "playback_failed"]
| fields if(evento = "catalog_unavailable", "Catálogo", "Reproducción") as Tipo,
         if(evento = "catalog_unavailable", coalesce(fase, "Sin fase registrada"), "AudioPlayer") as Fase,
         if(evento = "catalog_unavailable", coalesce(causa, "Sin causa registrada"), coalesce(errorAudio, "UNKNOWN")) as Causa,
         if(coalesce(fuente, "") = "voice", "Voz", if(coalesce(fuente, "") = "widget", "Widget", "Sin clasificar")) as Canal
| stats count(*) as Eventos by Tipo, Fase, Causa, Canal
| sort Eventos desc
| display Tipo, Fase, Causa, Canal, Eventos
