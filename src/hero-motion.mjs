import { AnimationMixer, DoubleSide, LoopOnce, MeshBasicMaterial } from 'three';

// Call once with fresh GLTFLoader results. Attach both scenes to the same parent.
export function bindHero(arms, doors) {
  const mask = doors.scene.getObjectByName('PortalMask');
  if (!mask?.isMesh) throw Error('Missing doorway occluder');
  const original = mask.material;
  const order = mask.renderOrder;
  const depthOnly = new MeshBasicMaterial({
    colorWrite: false, depthWrite: true, side: DoubleSide
  });
  mask.material = depthOnly;
  mask.renderOrder = -100;
  mask.castShadow = false;
  function track(asset, name, offset) {
    const clip = asset.animations.find(a => a.name === name);
    if (!clip) throw Error('Missing animation ' + name);
    const mixer = new AnimationMixer(asset.scene);
    const action = mixer.clipAction(clip);
    action.setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    action.paused = true;
    return {
      at(t) {
        action.time = offset + Math.max(0, Math.min(1,t)) * (clip.duration - offset);
        mixer.update(0);
      },
      stop() { mixer.stopAllAction(); mixer.uncacheRoot(asset.scene); }
    };
  }
  const robot = track(arms,'ClearDoorway',1/24);
  const door = track(doors,'OpenDoors',0);
  function seek(progress) {
    const frame = Math.min(1, Math.max(0, progress)) * 64;
    robot.at((frame - 6) / 42);
    door.at((frame - 32) / 24);
  }
  seek(0);
  return { seek, dispose() {
    robot.stop(); door.stop();
    mask.material = original; mask.renderOrder = order;
    depthOnly.dispose();
  }};
}
