// ============================================================================
// SugarMag Bike Fit System — Parametric Cycling Cleat Leg-Length Shim
// ============================================================================
// Compatible with OpenSCAD Customizer and MakerWorld Parametric Model Maker.
//
// Supports 2-bolt (SPD / MTB / Gravel), 3-bolt (SPD-SL / Look / Time Road),
// and 4-bolt (Speedplay / Wahoo Direct-Mount) cycling shoe cleat patterns.
//
// Prints flat on the build plate (Z = 0) with zero supports.
// Recommended slicer settings: PETG / ABS / ASA / Nylon, 100% infill, 5+ walls,
// 0.16–0.20 mm layer height. Always use longer bolts (+shim thickness).
// ============================================================================

/* [Primary Settings] */
// Cleat mounting pattern
cleat_type = "3bolt"; // [2bolt:2-Bolt (SPD / MTB / Gravel), 3bolt:3-Bolt (SPD-SL / Look / Time), 4bolt:4-Bolt (Speedplay Direct)]

// Shim thickness in mm (0.4 mm makes a fast 2-layer test-fit slice)
shim_thickness_mm = 3.0; // [0.4:0.2:15.0]

// Bolt hole style
hole_style = "slotted"; // [slotted:Slotted (adjustable), round:Round clearance holes]

// Bolt clearance added to nominal M5 (2/3-bolt) or M4 (4-bolt) diameter (mm)
bolt_clearance_mm = 0.6; // [0.2:0.1:1.4]

// Outer footprint margin preset
size_preset = "standard"; // [compact:Compact, standard:Standard, wide:Wide]

/* [Advanced Overrides (0 = standard preset)] */
// 2-bolt SPD lateral hole spacing (mm; standard = 14.0)
spd_spacing_x = 14.0; // [10:0.5:22]

// 3-bolt rear pair lateral spacing (mm; standard = 33.0)
road_rear_x = 33.0; // [28:0.5:38]

// 3-bolt front-to-rear height (mm; standard = 32.0)
road_height_y = 32.0; // [28:0.5:38]

// Include Look Memory Eyelet center relief hole on 3-bolt shims
include_3bolt_center_relief = true;

// 4-bolt Speedplay front pair spacing (mm; standard = 17.5)
speedplay_front_x = 17.5; // [14:0.5:26]

// 4-bolt Speedplay rear pair spacing (mm; standard = 23.8)
speedplay_rear_x = 23.8; // [16:0.5:30]

// 4-bolt Speedplay front-to-rear spacing (mm; standard = 55.6)
speedplay_length_y = 55.6; // [45:0.2:62]

/* [Hidden] */
$fn = 64;
margin_delta = (size_preset == "compact") ? -2.0 : (size_preset == "wide") ? 2.5 : 0.0;

module bolt_cutout(cx, cy, width, length) {
  translate([cx, cy, -1]) {
    if (hole_style == "slotted" && length > width + 0.1) {
      half_s = (length - width) / 2;
      linear_extrude(height = shim_thickness_mm + 2)
        hull() {
          translate([0,  half_s]) circle(d = width);
          translate([0, -half_s]) circle(d = width);
        }
    } else {
      cylinder(h = shim_thickness_mm + 2, d = width);
    }
  }
}

module shim_2bolt() {
  half_w = 18.0 + margin_delta;
  half_l = 23.0 + margin_delta;
  r = max(4.0, 9.0 + margin_delta * 0.5);
  hole_w = 5.0 + bolt_clearance_mm + (hole_style == "slotted" ? 0.2 : 0.0);
  slot_l = 15.0;

  difference() {
    linear_extrude(height = shim_thickness_mm)
      hull() {
        translate([-(half_w - r), -(half_l - r)]) circle(r = r);
        translate([ (half_w - r), -(half_l - r)]) circle(r = r);
        translate([ (half_w - r),  (half_l - r)]) circle(r = r);
        translate([-(half_w - r),  (half_l - r)]) circle(r = r);
      }

    bolt_cutout(-spd_spacing_x / 2, 0, hole_w, slot_l);
    bolt_cutout( spd_spacing_x / 2, 0, hole_w, slot_l);
  }
}

module shim_3bolt() {
  r_rear = max(8.0, 12.5 + margin_delta);
  r_front = max(9.0, 13.5 + margin_delta);
  hole_w = 5.0 + bolt_clearance_mm + (hole_style == "slotted" ? 0.6 : 0.0);
  slot_l = 11.0;
  y_rear = -road_height_y / 2 + 0.5;
  y_front = road_height_y / 2 + 0.5;

  difference() {
    linear_extrude(height = shim_thickness_mm)
      hull() {
        translate([-18.5, -18.5]) circle(r = r_rear);
        translate([ 18.5, -18.5]) circle(r = r_rear);
        translate([  0.0,  20.0]) circle(r = r_front);
      }

    bolt_cutout(-road_rear_x / 2, y_rear, hole_w, slot_l);
    bolt_cutout( road_rear_x / 2, y_rear, hole_w, slot_l);
    bolt_cutout( 0.0,             y_front, hole_w, slot_l);

    if (include_3bolt_center_relief) {
      translate([0, -2.5, -1])
        cylinder(h = shim_thickness_mm + 2, d = 6.5);
    }
  }
}

module shim_4bolt() {
  r = max(7.0, 10.5 + margin_delta);
  hole_w = 4.0 + bolt_clearance_mm + (hole_style == "slotted" ? 0.3 : 0.0);
  slot_l = 9.0;
  half_y = speedplay_length_y / 2;

  difference() {
    linear_extrude(height = shim_thickness_mm)
      hull() {
        translate([-14.5, -28.5]) circle(r = r);
        translate([ 14.5, -28.5]) circle(r = r);
        translate([ 11.5,  28.5]) circle(r = r);
        translate([-11.5,  28.5]) circle(r = r);
      }

    bolt_cutout(-speedplay_rear_x  / 2, -half_y, hole_w, slot_l);
    bolt_cutout( speedplay_rear_x  / 2, -half_y, hole_w, slot_l);
    bolt_cutout(-speedplay_front_x / 2,  half_y, hole_w, slot_l);
    bolt_cutout( speedplay_front_x / 2,  half_y, hole_w, slot_l);
  }
}

echo(str("SugarMag Leg Length Shim | ", cleat_type, " | ", shim_thickness_mm, " mm | ", hole_style));

if (cleat_type == "2bolt") {
  shim_2bolt();
} else if (cleat_type == "4bolt") {
  shim_4bolt();
} else {
  shim_3bolt();
}
