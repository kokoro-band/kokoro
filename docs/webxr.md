# WebXR Support and Debugging

## Supported devices

| Status | Device / Browser | Notes |
|---|---|---|
| Verified | Meta Quest 3 / Meta Quest Browser | Tested against local dev server over `adb reverse` |
| Expected (unverified) | Meta Quest 2, 3S, Pro / PC VR (Windows Chrome, Edge + OpenXR) / Galaxy XR Chrome | Not yet tested on hardware |
| Unsupported | Apple Vision Pro Safari (no controllers), PICO Browser, Safari (iOS/macOS), Firefox | Use 2D/3D view |

## Requirements, controls, and limits

- Requires HTTPS or `localhost`, and immersive sessions must start inside a user click (the VR entry button). Meta Quest requires a configured Guardian boundary and both controllers (hand tracking is unsupported).
- The entry card shows the starting room and controller instructions. After denying headset permission, retry from the same card. On an unsupported device, return to the selected room in 3D.
- The left stick moves along the direction you face. The right stick snap-turns 30 degrees. Aim at the green floor ring and release the trigger to land at its center. An orange dot marks a door or piece of furniture. Press the trigger to toggle the door or grab the item. Walls and windows stop the ray at the first surface.
- **Furniture manipulation:** Grip or trigger grabs furniture (follows ray at 0.6x floor distance, one item at a time; the holding hand cannot move or turn); holding-hand stick left/right rotates in 15-degree steps and stops on wall collision. Releasing commits one undoable save; exiting VR or disconnecting while holding restores the original pose.
- **Limits:** VR supports inspection, movement, and rotation only (no catalog, add/delete, or AI UI). Entering VR while focused on a single room starts in that room while allowing walking into and editing adjacent rooms (exiting restores the focused room in 3D). Doors narrower than 60cm cannot be walked through, and door open/closed state is not persisted. Stick axis mapping targets Meta Quest controllers.

3D and VR share furniture models, positions, rotations, floor finish and lighting. VR shows full-height walls and ceilings. The overhead 3D view lowers nearby walls so you can see into the rooms.

## Verification record

| Environment | Verified behavior |
|---|---|
| Quest 3 with Meta Quest Browser over USB on September 18 and 20, 2026 | Checked scale, teleportation, walking, snap turns, wall collisions and doors. Opened GLB furniture models and moved them with a controller. |
| Quest 3 with Meta Quest Browser 152.1 over USB on October 6, 2026 (`e29f34e`) | Entered and exited VR three times, grabbed and rotated furniture, persisted a drop after reload, canceled by exiting while holding an item, and continued editing the layout in 2D and 3D. |
| Desktop Chrome with the Meta IWER 2.8 Quest 3 profile on November 25, 2026 | Both rooms displayed the same 20 models and transforms as 3D. Starting in a selected room allowed walking and snap-turning, grabbing and rotating a desk in the other room, saving and returning to 3D. Subsequent desktop checks confirmed that walls block targets, teleportation lands at the center of the floor ring, and users can retry permission or return to 3D on mobile-width screens. |

The updated interactions still need headset checks for frame rate and comfort. The headset record covers a local server accessed through `adb reverse`. [Meta IWER](https://github.com/meta-quest/immersive-web-emulation-runtime)

## Local Quest debugging

Vite's default dev server can bind IPv6 only, which prevents `adb reverse` from connecting. Bind IPv4 explicitly:

```bash
cd frontend && vp dev --host 127.0.0.1
adb reverse tcp:5173 tcp:5173
```

1. Open `http://localhost:5173` in Meta Quest Browser (`localhost` is exempt from HTTPS).
2. Inspect Console and Network from desktop Chrome at `chrome://inspect/#devices`.
3. Without a headset, use the Immersive Web Emulator Chrome extension or PC VR (Quest Link / SteamVR) for quick checks.
