fields @timestamp, @message
| filter @message like /ANALYTICS_EVENT/
| parse @message /"eventName":"(?<nombreEvento>[^"]+)"/
| parse @message /"source"\s*:\s*"(?<fuente>[^"]+)"/
| parse @message /"surface"\s*:\s*"(?<superficie>[^"]+)"/
| parse @message /"choice"\s*:\s*"(?<eleccion>[^"]+)"/
| filter nombreEvento="choice_selected" and (fuente="voice" or fuente="widget")
| stats count(*) as `Elecciones`
  by if(fuente="widget", "Pantalla", "Voz") as `Fuente`,
     if(fuente="widget", if(ispresent(superficie), superficie, "widget"), "voice") as `Superficie`,
     if(eleccion="story", "Cuento", if(eleccion="music", "Musica", "Otro")) as `Opcion`
| sort `Elecciones` desc
| display `Fuente`, `Superficie`, `Opcion`, `Elecciones`
