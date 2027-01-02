'use strict';
// ---------- Architecture v2: road spatial index ----------
// Behaviour-compatible extraction of the v0.6.6 road lookup. The public legacy
// function name remains available while navigation is migrated subsystem-by-subsystem.

const ROAD_INDEX_CELL_V066 = window.NRTS_CONFIG?.navigation?.roadIndexCell || 180;
const ACTIVE_ROAD_NETWORK_V2 = window.NRTS_ROAD_NETWORK_V7 || ROAD_NETWORK_V066;
const roadSegmentsV066 = [];
const roadBucketsV066 = new Map();

function roadBucketKeyV066(gx, gy) {
  return gx*65536+gy;
}

for (const road of ACTIVE_ROAD_NETWORK_V2) {
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i], pad = road.width / 2;
    const seg = { road, a, b, segmentIndex:i - 1 };
    roadSegmentsV066.push(seg);
    const minGX = Math.floor((Math.min(a.x,b.x)-pad)/ROAD_INDEX_CELL_V066);
    const maxGX = Math.floor((Math.max(a.x,b.x)+pad)/ROAD_INDEX_CELL_V066);
    const minGY = Math.floor((Math.min(a.y,b.y)-pad)/ROAD_INDEX_CELL_V066);
    const maxGY = Math.floor((Math.max(a.y,b.y)+pad)/ROAD_INDEX_CELL_V066);
    for (let gx=minGX; gx<=maxGX; gx++) {
      for (let gy=minGY; gy<=maxGY; gy++) {
        const key=roadBucketKeyV066(gx,gy);
        if (!roadBucketsV066.has(key)) roadBucketsV066.set(key,[]);
        roadBucketsV066.get(key).push(seg);
      }
    }
  }
}

const NO_ROADS_V2=[];
// The same arithmetic as closestPointOnSegmentV066, without a new object for every piece of road
// that is looked at: the best one is written in `roadHitV2`. Gives its piece, or null off the road.
const roadHitV2={x:0,y:0,t:0,distance:0,score:0};
for (const seg of roadSegmentsV066) {
  seg.vx=seg.b.x-seg.a.x; seg.vy=seg.b.y-seg.a.y; seg.len2=seg.vx*seg.vx+seg.vy*seg.vy;
  seg.half=seg.road.width/2; seg.clear2=seg.half*seg.half*1.000001+1e-6; seg.ease=(ROAD_CLASS_PRIORITY_V066[seg.road.roadClass] || 0)*.08;
}
// A finer net over the same pieces, in the same order: in most of its cells no road comes at all.
const ROAD_FINE_V2=45, roadFineColsV2=Math.ceil(WORLD.width/ROAD_FINE_V2), roadFineRowsV2=Math.ceil(WORLD.height/ROAD_FINE_V2), roadFineV2=new Array(roadFineColsV2*roadFineRowsV2).fill(NO_ROADS_V2);
for (const seg of roadSegmentsV066) {
  const pad=seg.half+1, cell=v=>Math.floor(v/ROAD_FINE_V2);
  for (let gy=Math.max(0,cell(Math.min(seg.a.y,seg.b.y)-pad)); gy<=Math.min(roadFineRowsV2-1,cell(Math.max(seg.a.y,seg.b.y)+pad)); gy++)
    for (let gx=Math.max(0,cell(Math.min(seg.a.x,seg.b.x)-pad)); gx<=Math.min(roadFineColsV2-1,cell(Math.max(seg.a.x,seg.b.x)+pad)); gx++) {
      if (closestPointOnSegmentV066((gx+.5)*ROAD_FINE_V2,(gy+.5)*ROAD_FINE_V2,seg.a,seg.b).distance>pad+ROAD_FINE_V2*.7072) continue;
      const i=gy*roadFineColsV2+gx; if (roadFineV2[i]===NO_ROADS_V2) roadFineV2[i]=[seg]; else roadFineV2[i].push(seg);
    }
}
function roadSegmentAtV2(px,py) {
  const fx=Math.floor(px/ROAD_FINE_V2), fy=Math.floor(py/ROAD_FINE_V2);
  const candidates=fx>=0&&fy>=0&&fx<roadFineColsV2&&fy<roadFineRowsV2 ? roadFineV2[fy*roadFineColsV2+fx] : roadBucketsV066.get(roadBucketKeyV066(Math.floor(px/ROAD_INDEX_CELL_V066),Math.floor(py/ROAD_INDEX_CELL_V066))) || NO_ROADS_V2;
  let bestSeg=null;
  for (let i=0;i<candidates.length;i++) {
    const seg=candidates[i], a=seg.a;
    let t=0, x=a.x, y=a.y;
    if (seg.len2>.0001) { t=Math.max(0,Math.min(1,((px-a.x)*seg.vx+(py-a.y)*seg.vy)/seg.len2)); x=a.x+seg.vx*t; y=a.y+seg.vy*t; }
    const dx=px-x, dy=py-y;
    if (dx*dx+dy*dy>seg.clear2) continue;
    const distance=Math.hypot(dx,dy);
    if (distance>seg.half) continue;
    const score=distance/Math.max(1,seg.half)-seg.ease;
    if (!bestSeg || score<roadHitV2.score) { bestSeg=seg; roadHitV2.x=x; roadHitV2.y=y; roadHitV2.t=t; roadHitV2.distance=distance; roadHitV2.score=score; }
  }
  return bestSeg;
}
roadNetworkAtV066 = function roadNetworkAtArchitectureV2(x,y) {
  const seg=roadSegmentAtV2(x,y);
  return seg && {x:roadHitV2.x,y:roadHitV2.y,t:roadHitV2.t,distance:roadHitV2.distance,road:seg.road,segmentIndex:seg.segmentIndex,score:roadHitV2.score};
};

window.NRTS_ROAD_INDEX_V2 = Object.freeze({
  segmentAt:roadSegmentAtV2,
  cell:ROAD_INDEX_CELL_V066,
  segments:roadSegmentsV066.length,
  buckets:roadBucketsV066.size,
  roadCount:ACTIVE_ROAD_NETWORK_V2.length,
  battlefieldV7:Boolean(window.NRTS_ROAD_NETWORK_V7)
});
