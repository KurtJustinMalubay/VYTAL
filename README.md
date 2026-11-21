# VYTAL

## Onboarding questionnaire

- Add or edit questions in `lib/onboarding-questions.ts`. Questions are rendered in array order, and each question needs an `id`, `step`, `title`, `subtitle`, and `type`.
- Supported types are `single-select`, `multi-select`, `text`, `number`, `composite`, and `consent`.
- Progress is calculated as `completed index / total question count`, rounded to a percentage. It advances when the user presses Continue and resets to 100% on the final loading screen.
- Validation helpers live in `lib/onboarding-validation.ts`.
- The assessment is saved to `sessionStorage` under `vytal-onboarding`.
- Replace `submitAssessment()` in `components/onboarding-questionnaire.tsx` with the real assessment submission/API call.
- Replace `onAssessmentReady()` in the same file with the AI-generated follow-up-questions flow. The placeholder timer calls it after approximately 3 seconds.
