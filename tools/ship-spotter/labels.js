// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// The model's 50 classes (ShipRSImageNet V1.1, level 3), in output order. "general" marks a catch-all class the
// dataset uses when the labellers could not tell the exact type; "dock" is infrastructure, not a ship.
window.SS_LABELS = [
  { n: "Ship", general: "ship" }, { n: "Warship", general: "warship" }, { n: "Submarine" }, { n: "Aircraft carrier", general: "aircraft carrier" },
  { n: "Enterprise" }, { n: "Nimitz" }, { n: "Midway" }, { n: "Ticonderoga" }, { n: "Destroyer", general: "destroyer" }, { n: "Atago DD" },
  { n: "Arleigh Burke DD" }, { n: "Hatsuyuki DD" }, { n: "Hyuga DD" }, { n: "Asagiri DD" }, { n: "Frigate", general: "frigate" }, { n: "Perry FF" },
  { n: "Patrol" }, { n: "Landing", general: "landing ship" }, { n: "YuTing LL" }, { n: "YuDeng LL" }, { n: "YuDao LL" }, { n: "YuZhao LL" },
  { n: "Austin LL" }, { n: "Osumi LL" }, { n: "Wasp LL" }, { n: "LSD_41 LL" }, { n: "LHA LL" }, { n: "Commander" },
  { n: "Auxiliary Ships", general: "auxiliary ship" }, { n: "Medical ship" }, { n: "Test ship" }, { n: "Training ship" }, { n: "AOE" },
  { n: "Masyuu AS" }, { n: "Sanantonio AS" }, { n: "EPF" }, { n: "Merchant", general: "merchant ship" }, { n: "Container Ship" }, { n: "RoRo" },
  { n: "Cargo" }, { n: "Barge" }, { n: "Tugboat" }, { n: "Ferry" }, { n: "Yacht" }, { n: "Sailboat" }, { n: "Fishing Vessel" },
  { n: "Oil Tanker" }, { n: "Hovercraft" }, { n: "Motorboat" }, { n: "DOCK", dock: true },
];
window.SS_MODEL = {
  url: "https://huggingface.co/Ghongha007/ship-spotter-rtdetr/resolve/main/ship_detector_int8.onnx",
  bytes: 149098610, revision: "v1",
  test: { images: 687, mAP: 0.688, mAP50: 0.779, mAP_small: 0.240 },
};
