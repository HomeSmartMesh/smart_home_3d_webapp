/**
 * Home API client: replaces the browser Hue bridge client and the MQTT client.
 * Reads /state and the /events stream of the Silent Home API and sends light
 * commands to /lighting/commands. The page is served same-origin with the API
 * proxy, so no bridge pairing, broker or CORS setup is needed.
 *
 * sent events:
 * - hue_all_lights   (hue v1 shaped, consumed by home_app.js)
 * - hue_light_state  (hue v1 shaped, consumed by home_app.js)
 * - three_param
 *
 * used events:
 * - three_list
 * - mesh_click
 * - mesh_hold
 * - mesh_control
 */
import * as three from "./three_app.js";
import * as control from "./three_control.js";
import config from "../config.js";

const api = config.home_api.base;

let state = null;
let hue_map = null;          // model hue name -> mesh name
let mqtt_map = null;         // model mqtt topic -> mesh name
let startup_sent = false;
let last_sent = {};          // key -> JSON of the last value dispatched

let dimm = { busy: false, pending: null };

function init(){
    window.addEventListener('three_list', onThreeList, false);
    window.addEventListener('mesh_click', onMeshClick, false);
    window.addEventListener('mesh_hold', onMeshHold, false);
    window.addEventListener('mesh_control', onMeshControl, false);
    connect();
}

function send_custom_event(event_name, data){
    window.dispatchEvent(new CustomEvent(event_name, {detail: data}));
}

function connect(){
    const source = new EventSource(`${api}/events`);
    source.onmessage = e => {
        try {
            on_state(JSON.parse(e.data));
        } catch(err) {
            console.error(`home_api_app> bad event`, err);
        }
    };
    source.onerror = () => {
        console.warn(`home_api_app> event stream interrupted, the browser retries`);
    };
}

function on_state(s){
    state = s;
    apply();
}

function value(reading){
    return (reading && typeof(reading) == "object") ? reading.value : undefined;
}

function api_lights(){
    const lights = {};
    if(!state){
        return lights;
    }
    for(const room of state.lightingRooms || []){
        for(const light of room.lights){
            lights[light.name.toLowerCase()] = Object.assign({room: room.id}, light);
        }
    }
    return lights;
}

function find_light(hue_name){
    return api_lights()[String(hue_name).toLowerCase()];
}

function hue_shape(hue_name, light){
    const brightness = value(light.brightness);
    return {
        name: hue_name,
        modelid: "",
        state: {
            on: value(light.on) === true,
            bri: Math.round((typeof(brightness) == "number" ? brightness : 100) * 2.55),
            reachable: light.available === true
        }
    };
}

function changed(key, data){
    const json = JSON.stringify(data);
    if(last_sent[key] === json){
        return false;
    }
    last_sent[key] = json;
    return true;
}

function model_object(mesh_name){
    const scene = three.getScene();
    return scene ? scene.getObjectByName(mesh_name) : undefined;
}

function apply(){
    if(!state){
        return;
    }
    if(hue_map){
        apply_lights();
    }
    if(mqtt_map){
        apply_heating();
        apply_floors();
    }
}

function apply_lights(){
    const lights = {};
    for(const hue_name in hue_map){
        const obj = model_object(hue_map[hue_name]);
        if(obj && obj.userData.type == "lightgroup"){
            continue;
        }
        const light = find_light(hue_name);
        if(!light){
            if(changed(`missing:${hue_name}`, true)){
                console.warn(`home_api_app> model light '${hue_name}' has no Home API light`);
            }
            continue;
        }
        lights[light.id] = hue_shape(hue_name, light);
    }
    if(!startup_sent){
        startup_sent = true;
        for(const id in lights){
            changed(`light:${id}`, lights[id]);
        }
        send_custom_event("hue_all_lights", lights);
        return;
    }
    for(const id in lights){
        if(changed(`light:${id}`, lights[id])){
            send_custom_event("hue_light_state", lights[id]);
        }
    }
}

function apply_heating(){
    const rooms = {};
    for(const room of state.heatingRooms || []){
        rooms[room.id] = room;
    }
    for(const [topic, room_id] of Object.entries(config.home_api.heating)){
        const mesh_name = mqtt_map[topic];
        const demand = rooms[room_id] ? value(rooms[room_id].valveDemandPct) : undefined;
        if(!mesh_name || typeof(demand) != "number"){
            continue;
        }
        const ratio = Math.sqrt(Math.min(Math.max(demand / 100, 0), 1));
        if(changed(`heat:${mesh_name}`, ratio)){
            send_custom_event('three_param', {name: mesh_name, color_ratio: ratio});
        }
    }
}

function apply_floors(){
    const rooms = {};
    for(const room of state.roomClimate || []){
        rooms[room.id] = room;
    }
    for(const [mesh_name, room_id] of Object.entries(config.home_api.floors)){
        const temp = rooms[room_id] ? value(rooms[room_id].temperatureC) : undefined;
        if(!model_object(mesh_name) || typeof(temp) != "number"){
            continue;
        }
        const ratio = Math.min(Math.max((temp - 15.0) / 28.0, 0), 1);
        if(changed(`floor:${mesh_name}`, ratio)){
            send_custom_event('three_param', {name: mesh_name, color_ratio: ratio});
        }
    }
}

function onThreeList(e){
    if(e.detail.type == "hue"){
        hue_map = e.detail.map;
    }
    else if(e.detail.type == "mqtt"){
        mqtt_map = e.detail.map;
    }
    else{
        return;
    }
    // The bridge and broker gateway models are only needed for browser pairing.
    for(const name of config.home_api.hide){
        if(model_object(name)){
            send_custom_event("three_param", {name: name, visible: false});
        }
    }
    apply();
}

/** Lights of a model light group: every descendant carrying a hue name. */
function group_lights(mesh_name){
    const lights = [];
    const obj = model_object(mesh_name);
    if(!obj){
        return lights;
    }
    obj.traverse(child => {
        if(child !== obj && typeof(child.userData.hue) != "undefined"){
            const light = find_light(child.userData.hue);
            if(light){
                lights.push(light);
            }
        }
    });
    return lights;
}

/** The narrowest Home API target covering a model group: an equal group, else its room. */
function group_target(lights){
    const ids = new Set(lights.map(l => l.id));
    if(!ids.size){
        return null;
    }
    for(const room of state.lightingRooms){
        for(const group of room.groups || []){
            if(group.lightIds.length == ids.size && group.lightIds.every(id => ids.has(id))){
                return {scope: "group", id: group.id};
            }
        }
    }
    for(const room of state.lightingRooms){
        if([...ids].every(id => room.lights.some(l => l.id == id))){
            return {scope: "room", id: room.id};
        }
    }
    return null;
}

function target_of(detail){
    const hue_name = detail.userData.hue;
    if(typeof(hue_name) == "undefined" || !state){
        return null;
    }
    if(detail.userData.type == "lightgroup"){
        const lights = group_lights(detail.name);
        const target = group_target(lights);
        if(!target){
            console.warn(`home_api_app> light group '${hue_name}' matches no Home API group or room`);
            return null;
        }
        return Object.assign(target, {lights: lights});
    }
    const light = find_light(hue_name);
    if(!light){
        console.warn(`home_api_app> '${hue_name}' has no Home API light`);
        return null;
    }
    return {scope: "light", id: light.id, lights: [light]};
}

async function command(target, field, val){
    const response = await fetch(`${api}/lighting/commands`, {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({scope: target.scope, id: target.id, field: field, value: val})
    });
    const result = await response.json().catch(() => ({}));
    if(!response.ok){
        console.warn(`home_api_app> ${target.scope} '${target.id}' ${field}=${val} refused: ${response.status} ${result.error || ""}`);
    }
    else{
        console.log(`home_api_app> ${target.scope} '${target.id}' ${field}=${val}`, result.results);
    }
    return response.ok;
}

function onMeshClick(e){
    const target = target_of(e.detail);
    if(!target){
        return;
    }
    const any_on = target.lights.some(l => value(l.on) === true);
    command(target, "on", !any_on);
}

function onMeshHold(e){
    const target = target_of(e.detail);
    if(!target){
        return;
    }
    const on = target.lights.filter(l => value(l.on) === true);
    const initial = on.length ? Math.max(...on.map(l => value(l.brightness) || 0)) / 100 : 0;
    control.run(e.detail, initial);
}

async function dimm_send(){
    if(dimm.busy || !dimm.pending){
        return;
    }
    const {target, val} = dimm.pending;
    dimm.pending = null;
    dimm.busy = true;
    try {
        if(val <= 0){
            await command(target, "on", false);
        }
        else{
            await command(target, "brightness", Math.min(100, Math.max(1, Math.round(val * 100))));
        }
    } finally {
        dimm.busy = false;
        // The API runs one lighting command at a time: send only the latest value next.
        dimm_send();
    }
}

function onMeshControl(e){
    const target = target_of(e.detail);
    if(!target){
        return;
    }
    dimm.pending = {target: target, val: e.detail.val};
    dimm_send();
}

export{init};
