# Optional plan scale and CCTV optical coverage

## Across all four systems
Open a floor plan in Fire, CCTV, Intruder or Access. In **Canvas options (⋯)** choose **Calibrate · 2 points**. Tap the two ends of a dimension on the plan, then enter the real distance in metres. The app stores the normalised endpoints and known length **on that floor only**. Choose **Measure distance** from the same menu to tap another pair of points and see the estimated straight-line distance. The measurement overlay is temporary, while a calibrated scale bar appears on exported drawings. **Clear scale** removes the reference without deleting the plan, devices or cables. You can continue using any project without calibration.

The scale updates with floor rotation and canvas expansion, does not propagate to newly created floors, and is invalidated on plan replacement. Saved projects and editable backups include the floor scale alongside their existing data.

For fire-alarm design and site surveys, all estimated distances need confirmation against the actual building and applicable British Standards; the tool does not itself certify compliance, detector spacing, audibility or field performance.

## CCTV lenses and viewing ranges
Select an existing camera and open **Object properties → CCTV coverage preview**. With a calibrated floor, the reach is entered in metres; otherwise the legacy percent-of-plan control remains. Choose **Lens and sensor settings → Calculate from lens** and enter the camera's *active sensor width* in mm and *actual focal length* in mm. The UI calculates rectilinear **horizontal** FOV with `2 × atan(sensor width / (2 × focal length))`. Manual FOV remains available, and dragging FOV edge handles switches the angle back to manual. Dragging the reach handle updates metres on a calibrated plan.

The overlay is a 2D planning aid, not a photometric design or DORI compliance calculation. Lens distortion, mounting height, tilt, varifocal setting, obstructions, and manufacturer specifications can change real coverage. PTZ circles denote a pan envelope only, not continuous simultaneous coverage.

## Verification
`BROWSER=webkit node tests/scale-calibration-cctv.cjs` exercises real pointer tapping, per-floor persistence, metric conversion, a rectilinear 90-degree example, export rendering, and rotated floor geometry. The normal regression suite also runs this check in Chromium.
