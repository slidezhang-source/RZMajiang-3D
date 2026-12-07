export function shuffleTimeline(mix: boolean) {
  const plateRaiseEnd = 0.32;
  const intakeStart = 0.76;
  const intakeEnd = 2.44;
  const rumbleStart = 3.08;
  const liftStart = mix ? 4.14 : rumbleStart;
  const liftEnd = liftStart + 0.87;
  return {
    plateRaiseEnd,
    scatterEnd: 0.98,
    plateLowerStart: 0.70,
    plateLowerEnd: 1.22,
    intakeStart,
    intakeEnd,
    plateCloseStart: intakeEnd,
    plateCloseEnd: 2.9,
    rumbleStart,
    liftStart,
    liftEnd,
    end: liftEnd + 0.42,
  };
}

export type ShuffleTimeline = ReturnType<typeof shuffleTimeline>;
