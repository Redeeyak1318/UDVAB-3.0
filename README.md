# UDVAB 3.0 | Hybrid hero kit

Read docs/UDVAB-3.0-PRD.pdf (launch scope 1.1) first. The ZIP contains assets and a Three.js adapter, not a finished website. Keep docs, source and reference outside the deployed public directory. The mark and favicon are design drafts. Request the branch’s official IEEE logo separately. Reference dates and events are examples.

## Compositing

1. Copy public/ into the web app's public folder. Use /images/Lab.webp beneath a transparent Three.js canvas. Show both in the same 16:9 box, with no independent cropping. In portrait, use /images/Mobile.webp by itself. For reduced motion and WebGL failures use /images/Still.webp on desktop. Show live HTML for navigation, title, notices and registration even during loading.
2. Create a perspective camera with vertical FOV 28.89°, aspect 16/9, near 0.1, far 100, position (0, 2.08, 16), rotation X 0.035 radians. Use neutral studio lighting, softbox lights at (±5,7,4), a rear light at (0,6,-2) and contact shadows on y=0. Match the reference visually. Neither GLB contains lights.
3. Load both GLBs with GLTFLoader. Use the original scene transforms. Import the supplied helper from src/hero-motion.mjs. It needs the app's three dependency. Example inside the client initialization function follows.

```js
const [arms, doors] = await Promise.all([
  loader.loadAsync('/models/robotic-arms.glb'),
  loader.loadAsync('/models/mechanical-doors.glb')
]);
const hero = bindHero(arms, doors);
scene.add(arms.scene, doors.scene);
function onProgress(progress) {
  hero.seek(progress);
  renderer.render(scene, camera);
}
onProgress(0);
```

4. Feed normalized hero scroll to onProgress in either direction. No timers or scroll locking. Arms retract from 9–75% and doors open from 50–87.5%. Keep the view steady while the doors move. For an optional final push, scale the entire aligned composition together. Use a separate HTML layer for the editable heading, with the draft mark centered above the door around 19% of hero height. Allow a direct skip to the events.
5. On teardown remove scroll handlers, call hero.dispose(), then release scenes and renderer resources as appropriate. Avoid sharing the mutated objects across simultaneous mounts.

## Essential render detail

PortalMask in mechanical-doors.glb hides the portions of the moving panels that slide behind the wall. bindHero changes it to a depth-only occluder before the first draw. A standalone GLB viewer may show a grey surround. In the website keep depth testing enabled and both models in the same render pass. Never put the robot geometry behind the wall. The reference MP4 is a Blender motion study, not a required web dependency.

## Handoff and checks

Use the HTML title or the SVG mark once, avoiding duplicate text. Keep Explore Events, Register and the latest notice functional without JS animation. Verify camera alignment, reversed scroll, resizing, WebGL fallback and mobile cropping in the actual site. Blender was used for preview verification. Browser integration has not been tested here.

To rebuild from source with Blender 4.3, run blender -b -P source/build.py followed by python source/merge.py. Copy source/UDVAB-Arms.glb to public/models/robotic-arms.glb. Run blender -b -P source/doors.py and blender -b -P source/render.py from the extracted folder to create combined frames in source/sequence. The preview adds the wordmark separately.
