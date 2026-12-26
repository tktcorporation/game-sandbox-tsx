export const rifle={mag:18, reserve:54, body:19, critical:30, period:.109, reload:1.33, range:47}
export const rules={cycle:15, quietStart:3, masked:6, use:.47, exit:1.85, med:55, healTime:.65, maxShooters:2, commit:.38}
export const lure={reach:17,beats:3,spacing:.78,inspect:4.55,focus:2.15,fov:.66}
export const types={
  scout: {calibrate:1,lead:.34,name:'巡回機',eye:1.09,health:91,sight:21,fov:113,patrol:1.62,hunt:3.48,wind:.84,interval:1.55,damage:16,hue:0xcb5031},
  rush: {name:'追跡機',eye:.81,health:68,sight:15,fov:98,patrol:2.1,hunt:4.55,wind:.65,interval:1.12,damage:13,hue:0xffb233},
  watch: {lead:.38,name:'監視機',eye:1.43,health:128,sight:29,fov:146,patrol:1.04,hunt:2.05,wind:1.12,interval:2.12,damage:29,hue:0x23979a}
}
// Patrols are in world space. Upper floor points carry their own height.
export const patrols=[
  ['scout',[-8.3,15.45],[-15.2,13.4],[-15.4,20.9],[-6.5,23.25]],
  ['rush',[-21.45,12.55],[-21.5,5.65],[-14.55,6.02],[-14.55,14.3]],
  ['scout',[.6,24],[-.76,17.45],[1.8,17],[-.5,29.9]],
  ['scout',[11.15,22.7,3.2],[6.53,21.1,3.2],[6.38,16.77,3.2],[12.5,13.6,3.2]],
  ['rush',[19,22.8],[21.04,13.88],[16.09,8.1],[11.22,15]],
  ['watch',[-1.5,35.9],[-8.95,37.8],[-.6,45.62],[5.7,39.3]],
  ['scout',[-17.77,36.1],[-19.63,32],[-13.8,30.48],[-13.42,43.17]],
  ['rush',[14.3,37.11],[23.5,38.6],[19.96,46.8],[10.96,44.64]]
]
