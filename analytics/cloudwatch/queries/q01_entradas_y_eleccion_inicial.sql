fields @message
| filter @message like /ANALYTICS_EVENT/
| parse @message /"eventName":"(?<evento>[^"]+)"/
| parse @message /"source"\s*:\s*"(?<fuente>[^"]+)"/
| parse @message /"choice"\s*:\s*"(?<eleccion>[^"]+)"/
| filter evento = "choice_selected"
| fields coalesce(fuente, "") as origen, coalesce(eleccion, "") as opcion
| stats count(*) as Elecciones,
        sum(if(opcion = "story", 1, 0)) as Cuentos,
        sum(if(opcion = "music", 1, 0)) as `Música`,
        sum(if(opcion = "unknown", 1, 0)) as `No reconocidas`,
        sum(if(opcion in ["story", "music", "unknown"], 0, 1)) as `Opción sin clasificar`,
        sum(if(origen = "voice", 1, 0)) as Voz,
        sum(if(origen = "widget", 1, 0)) as Widget,
        sum(if(origen in ["voice", "widget"], 0, 1)) as `Canal sin clasificar`
| fields Cuentos + `Música` as reconocidas
| fields if(reconocidas > 0, round(100.0 * Cuentos / reconocidas, 2), "N/A") as `Cuentos (%)`,
         if(reconocidas > 0, round(100.0 * `Música` / reconocidas, 2), "N/A") as `Música (%)`
| display Elecciones, Cuentos, `Cuentos (%)`, `Música`, `Música (%)`, `No reconocidas`, `Opción sin clasificar`, Voz, Widget, `Canal sin clasificar`
