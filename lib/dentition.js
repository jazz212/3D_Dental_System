import { ageInYears } from "./age.js";

// The clinic charts patients aged 6 and under on the baby-teeth model and
// patients aged 7 and over on the adult model. This is the clinic's decision:
// real mouths are mixed (some baby, some adult teeth) from about 6 to 12.
const LAST_BABY_TEETH_AGE = 6;

// "baby" or "adult": the teeth model for the patient's age on the chart's
// date, so an old chart shows the teeth the patient had then. The birth date
// is used when known and the chart date isn't before it; otherwise the age
// typed in before birth dates were required. With neither, the adult model
// is shown. birthInfo: { dateOfBirth, age } from lib/patients.js, or null.
export function dentitionOn(chartDate, birthInfo) {
  const ageFromBirthDate = ageInYears(birthInfo?.dateOfBirth, new Date(`${chartDate}T00:00+08:00`));
  const ageOnChartDate = ageFromBirthDate ?? birthInfo?.age ?? null;
  return ageOnChartDate !== null && ageOnChartDate <= LAST_BABY_TEETH_AGE ? "baby" : "adult";
}
