import * as home from "./home_app.js";
import * as home_api from "./home_api_app.js";

import config from "./../config.js";

// Register the Home API listeners before the model starts loading: a cached model
// can finish loading and announce its light and heater lists ('three_list')
// before a lazily imported client would be listening.
if(config.home_api.enabled){
    home_api.init();
}

home.init();

// Legacy browser clients: the Hue bridge needs a button-press pairing and MQTT a websocket broker.
if(config.hue.enabled){
    import('./hue_app.js').then(m => m.init());
}
if(config.mqtt.enabled){
    import('./mqtt_app.js').then(m => m.init());
}
