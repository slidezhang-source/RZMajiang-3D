const plateLowerStart = 0.96;
const plateLowerEnd = 1.46;
const intakeStart = 1.42;
const intakeEnd = 3.12;
const plateCloseStart = 3.18;
const plateCloseEnd = 3.67;

export function shuffleTimeline(mix: boolean) {
  const rumbleStart = 3.85;
  const liftStart = mix ? 4.91 : rumbleStart;
  const liftEnd = liftStart + 0.87;
  return {
    gatherEnd: 0.76,
    plateLowerStart, plateLowerEnd, intakeStart, intakeEnd, plateCloseStart, plateCloseEnd,
    rumbleStart, liftStart, liftEnd,
    end: liftEnd + 0.42,
  };
}

export type ShuffleTimeline = ReturnType<typeof shuffleTimeline>;
