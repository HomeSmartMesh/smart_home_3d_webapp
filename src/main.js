import * as home from "./home_app.js";

import config from "./../config.js";


home.init();

if(config.home_api.enabled){
    import('./home_api_app.js').then(m => m.init());
}
// Legacy browser clients: the Hue bridge needs a button-press pairing and MQTT a websocket broker.
if(config.hue.enabled){
    import('./hue_app.js').then(m => m.init());
}
if(config.mqtt.enabled){
    import('./mqtt_app.js').then(m => m.init());
}
