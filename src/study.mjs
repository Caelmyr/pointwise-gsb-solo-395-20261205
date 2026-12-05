import {motion} from './scene.mjs';
import {settings} from './timing.mjs';
import {lampSchedule} from './lamp.mjs';

// One shared physical motion, two real captures. Frame A is the earlier top-to-bottom
// scan whose first rows catch the bar still leaving the field; frame B is the reverse
// bottom-to-top scan whose late rows run into a lamp-off interval.
export const study={
  scene:motion({left:-10,speed:1.5,barWidth:4}),
  cameraA:settings({mode:'down',exposure:2,stride:.5,start:0}),
  cameraB:settings({mode:'up',exposure:2,stride:.5,start:14}),
  // The lamp goes dark in a mid-study gap. Down-scan frame A reads its high row numbers in
  // that gap while reverse up-scan frame B reads its low row numbers there, so rows 28–33
  // are lamp-off in both frames and their black pixels carry no proof of true darkness.
  lamp:lampSchedule([[0,13.75],[24,30]]),
  referenceTime:25,
  alternateReferenceTime:35,
  reshootBudget:{budgetRows:6,minSpan:12}
};

export function describeStudy() {
  return {
    scene:{left:study.scene.left,speed:study.scene.speed,barWidth:study.scene.barWidth},
    frameA:{mode:study.cameraA.mode,exposure:study.cameraA.exposure,stride:study.cameraA.stride,start:study.cameraA.start},
    frameB:{mode:study.cameraB.mode,exposure:study.cameraB.exposure,stride:study.cameraB.stride,start:study.cameraB.start},
    lampOnIntervals:study.lamp,
    referenceTime:study.referenceTime,
    alternateReferenceTime:study.alternateReferenceTime
  };
}
