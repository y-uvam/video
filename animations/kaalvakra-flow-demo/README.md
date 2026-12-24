# Kaalvakra flow demo — frame-by-frame proof scene

11s vertical scene at 24fps = **264 frames**, every frame inbetweened by the
rig engine (`../cartoon-common/cartoon_engine.js`): Kaalvakra walks in (walk
cycle + hair-strand secondary motion), stops, crouch-anticipation, raises his
arm (thunder), Yagya fire flares and dies, he roars
"अब इस दुनिया में कोई यज्ञ नहीं होगा!" with viseme lip-sync while sages recoil
and run, impact freeze + hook end card.

Authored with key poses + cycles only — zero AI images. This is the template
for authoring a full episode scene-by-scene (see CARTOON_PIPELINE.md).

Build: `./scripts/make_episode.sh kaalvakra-flow-demo --renderer canvas`
