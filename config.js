export default
{
    "scene":{
        "background":"0x4f6f8f"
    },
    "glb_model":"./3d_models/home.glb",
    "glTF_model":"./3d_models/home.gltf",
    "mouse":{
        click_hold_delay_ms : 600
    },
    "control":{
        "file":"./3d_models/configurator.gltf",
        "name":"slider",
        "space_range":3,
        "screen_move_sensitivity":150.0,
        "is_bullet_centered_not_slider":true,
        "sliderPos_CamToObj_ratio":0.3,
        "sliderScale_ToObj_ratio":2
    },
    "stats":{
        "enabled_by_default":true
    },
    "home_api":{
        "enabled":true,
        "base":"/api/home/v1",
        "hide":["Hue","MQTT"],
        "heating":{
            "lzig/kitchen heat":"kitchen",
            "lzig/living heat":"livingroom",
            "lzig/bathroom heat":"bathroom",
            "lzig/bedroom heat":"bedroom",
            "lzig/office heat":"office"
        },
        "floors":{
            "Balcony_floor":"balcony",
            "Bathroom_floor":"bathroom",
            "Bedroom_floor":"bedroom",
            "Hallway_floor":"hallway",
            "Kitchen_floor":"kitchen",
            "Livingroom_floor":"livingroom",
            "Office_floor":"office"
        }
    },
    "hue":{
        "ip":"10.0.0.38",
        "enabled":false,
        "slider_timer_ms":100,
        "poll_interval_ms":2000,
        "test_hsl":false
    },
    "mqtt":{
        "host":"10.0.0.34",
        "port":15675,
        "enabled":false
    },
    "effects":{
        "lights_toon_material":false,
        "outline":{
            "enabled":true,
            "show_gui":false,
            "visibleEdgeColor":"#004107",
            "hiddenEdgeColor":"#39160b"
        }
    }
}
