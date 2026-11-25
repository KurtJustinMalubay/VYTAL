export type QuestionType =
  | 'text'
  | 'number'
  | 'single-select'
  | 'multi-select'
  | 'composite'
  | 'consent'

export type Question = {
  id: string
  step: string
  title: string
  subtitle: string
  type: QuestionType
  optional?: boolean
  options?: string[]
  fields?: {
    id: string
    label: string
    type: 'text' | 'number' | 'sex'
    unit?: 'cm' | 'ft-in' | 'kg' | 'lbs' | 'in'
  }[]
  units?: string[]
  placeholder?: string
  consentText?: string
  otherTextField?: boolean
}

export const onboardingQuestions: Question[] = [
  { id: 'preferredName', step: 'Personal Demographics & Physical Baseline', title: 'What is your preferred name?', subtitle: 'Let us know what you would like VYTAL to call you.', type: 'text', placeholder: 'Your preferred name' },
  { id: 'demographics', step: 'Personal Demographics & Physical Baseline', title: 'What is your biological sex, age, and height?', subtitle: 'This helps us establish your baseline.', type: 'composite', fields: [
    { id: 'sex', label: 'Sex', type: 'sex' }, { id: 'age', label: 'Age', type: 'number' },
    { id: 'height', label: 'Height', type: 'number', unit: 'cm' },
  ], units: ['cm', 'ft-in'] },
  { id: 'weight', step: 'Personal Demographics & Physical Baseline', title: 'What is your current body weight?', subtitle: 'Use the unit that feels most familiar.', type: 'number', units: ['kg', 'lbs'], placeholder: 'Enter weight' },
  { id: 'measurements', step: 'Personal Demographics & Physical Baseline', title: 'What are your current body measurements?', subtitle: 'All measurements are optional and can be left blank.', type: 'composite', units: ['cm', 'inches'], fields: [
    { id: 'neck', label: 'Neck', type: 'number' }, { id: 'chest', label: 'Chest', type: 'number' },
    { id: 'waist', label: 'Waist', type: 'number' }, { id: 'hips', label: 'Hips', type: 'number' },
    { id: 'thighs', label: 'Thighs', type: 'number' },
  ] },
  { id: 'mainGoal', step: 'Primary Goals', title: 'What is your main goal?', subtitle: 'What are your overall goal in this fitness journey? Help VYTAL understand your journey by answering a few questions.', type: 'single-select', options: ['Lose weight / Fat loss', 'Build muscle / Hypertrophy', 'Build strength', 'Improve athletic performance', 'Stay consistent / Establish healthy habits'] },
  { id: 'targetMetric', step: 'Primary Goals', title: 'Do you have a specific target metric or timeline in mind?', subtitle: 'An objective and value can help us understand your destination. This is optional.', type: 'composite', optional: true, fields: [{ id: 'objective', label: 'Target objective', type: 'text' }, { id: 'value', label: 'Numeric goal value', type: 'text' }] },
  { id: 'experience', step: 'Fitness Experience & Activity Level', title: 'How would you describe your current fitness experience?', subtitle: 'Choose the description that fits you best.', type: 'single-select', options: ['Fitness Beginner: Little to no structured training experience; need guided, simple movements.', 'Intermediate: Exercise regularly (1-3 years); understand basic forms.', 'Fitness Enthusiast / Advanced: Consistent for 3+ years; looking to optimize performance and data-driven adjustments.'] },
  { id: 'trainingDays', step: 'Fitness Experience & Activity Level', title: 'How many days per week realistically can you commit to training?', subtitle: 'Choose a realistic schedule you can sustain.', type: 'single-select', options: ['2 days', '3 days', '4 days', '5+ days'] },
  { id: 'sessionLength', step: 'Fitness Experience & Activity Level', title: 'How long do you prefer your workout sessions to last?', subtitle: 'Your available time is an important part of the plan.', type: 'single-select', options: ['15-30 mins', '30-45 mins', '45-60 mins', '60+ mins'] },
  { id: 'dailySchedule', step: 'Fitness Experience & Activity Level', title: 'What does your typical daily schedule look like?', subtitle: 'Tell us about the rhythm of your day.', type: 'single-select', options: ['Sedentary desk job (sitting 8+ hours)', 'On your feet/active workday', 'Shift worker / Irregular hours', 'Student / Flexible schedule'] },
  { id: 'sleep', step: 'Fitness Experience & Activity Level', title: 'On average, how many hours of quality sleep do you get per night?', subtitle: 'Recovery is part of every strong routine.', type: 'single-select', options: ['Less than 5 hours', '5-6 hours', '7-8 hours', '8+ hours'] },
  { id: 'stress', step: 'Fitness Experience & Activity Level', title: 'How would you rate your typical daily stress levels?', subtitle: 'This helps us keep your plan realistic.', type: 'single-select', options: ['Low', 'Moderate', 'High / High-pressure environment'] },
  { id: 'obstacle', step: 'Fitness Experience & Activity Level', title: 'What is your biggest historical obstacle when trying to stick to a fitness or nutrition routine?', subtitle: 'There is no wrong answer.', type: 'single-select', options: ['Lack of time / Busy schedule', 'Lack of consistency / Motivation drop', 'Confusion over what exercises/foods to choose', 'Joint pain / Discomfort', 'Social events / Eating out', 'Previous burnouts from overly strict plans'] },
  { id: 'limitations', step: 'Injuries & Physical Limitations', title: 'Do you have any current or past injuries, chronic pain, or physical limitations?', subtitle: 'Select all that apply.', type: 'multi-select', options: ['None', 'Lower back pain', 'Knee discomfort', 'Shoulder limitations', 'Wrist/Elbow strain', 'Neck issues', 'Other'], otherTextField: true },
  { id: 'avoidedMovements', step: 'Injuries & Physical Limitations', title: 'Are there any movements or physical activities you have been advised to avoid by a healthcare professional?', subtitle: 'Share a movement or write "None" if no movements have been specified.', type: 'text', placeholder: 'Movements or activities to avoid' },
  { id: 'safetyRedFlags', step: 'Safety Screening', title: 'Do any of these exercise safety concerns apply to you?', subtitle: 'Have you been told to avoid exercise, experienced chest pain, dizziness or fainting, unexplained shortness of breath, or worsening joint or bone pain during activity?', type: 'single-select', options: ['No', 'Yes'] },
  { id: 'workoutLocation', step: 'Equipment Availability', title: 'Where do you primarily plan to work out?', subtitle: 'Choose the environment you will use most often.', type: 'single-select', options: ['Full Commercial Gym (Access to barbells, cables, machines, dumbbells)', 'Home Gym (Dumbbells, resistance bands, pull-up bar)', 'Bodyweight / Minimal Equipment (No equipment required)'] },
  { id: 'favoriteMovements', step: 'Equipment Availability', title: 'Which specific movement patterns or exercises do you love or actively want to include in your routine?', subtitle: 'You can skip this if you are open to suggestions.', type: 'text', optional: true, placeholder: 'Squats, pull-ups, running, kettlebell swings' },
  { id: 'avoidExercises', step: 'Equipment Availability', title: 'Are there any exercises or equipment you strongly dislike or prefer to avoid?', subtitle: 'Your preferences help us make the plan feel better to follow. This is optional.', type: 'text', optional: true, placeholder: 'Burpees, barbell bench press, running on a treadmill' },
  { id: 'trainingSplit', step: 'Equipment Availability', title: 'What is your current training split or weekly structure preference?', subtitle: 'Choose the structure you would like to follow.', type: 'single-select', options: ['Full Body (2-3 days/week)', 'Upper / Lower Split (4 days/week)', 'Push / Pull / Legs (PPL) (3-6 days/week)', 'Cardio & Conditioning focused', 'Let AI decide based on my availability'] },
  { id: 'strengthBenchmark', step: 'Equipment Availability', title: 'What is your general baseline strength or performance benchmark (if known)?', subtitle: 'This is optional; an estimate is completely fine.', type: 'text', optional: true, placeholder: 'Bodyweight squat easily, Bench press 40 kg, or 5km run time' },
  { id: 'dietPreference', step: 'Nutrition, Diet, & Preferences', title: 'What is your daily dietary preference or style?', subtitle: 'Choose the approach that describes you best.', type: 'single-select', options: ['Omnivore', 'Vegetarian', 'Vegan', 'Pescatarian', 'Keto', 'Low-Carb', 'Flexible / Balanced'] },
  { id: 'foodRestrictions', step: 'Nutrition, Diet, & Preferences', title: 'Do you have any food allergies, intolerances, or ingredients you strictly avoid?', subtitle: 'Select all that apply.', type: 'multi-select', options: ['Gluten-free', 'Dairy-free', 'Nuts', 'Shellfish', 'Soy', 'None', 'Other'], otherTextField: true },
  { id: 'mealCount', step: 'Nutrition, Diet, & Preferences', title: 'How many meals do you prefer to eat per day?', subtitle: 'Choose the pattern that feels most manageable.', type: 'single-select', options: ['2 meals', '3 meals (Standard)', '4-5 smaller meals / snacks'] },
  { id: 'trackingExperience', step: 'Granular Nutrition & Metabolic History', title: 'Have you tracked calories or macros before?', subtitle: 'There is no judgment, only useful context.', type: 'single-select', options: ['Never', 'Tried it briefly, found it too tedious', 'Yes, comfortable tracking', 'Prefer intuitive eating / structural meal templates without strict logging'] },
  { id: 'eatingPattern', step: 'Granular Nutrition & Metabolic History', title: 'What are your typical eating patterns or meal frequencies throughout the day?', subtitle: 'Choose the pattern closest to your normal routine.', type: 'single-select', options: ['3 standard meals (Breakfast, Lunch, Dinner)', 'Intermittent fasting / Skips breakfast', 'Frequent grazing / Multiple small meals', 'Shift-based irregular eating times'] },
  { id: 'nutritionGoal', step: 'Granular Nutrition & Metabolic History', title: 'Do you have specific performance or lifestyle nutrition goals?', subtitle: 'Select the priorities that matter most to you.', type: 'multi-select', options: ['High protein intake for muscle building', 'Sustained energy for endurance', 'Blood sugar / Energy stability throughout the day', 'Quick 15-minute meal prep options (due to busy schedule)'] },
  { id: 'hydration', step: 'Granular Nutrition & Metabolic History', title: 'What is your relationship with fluid and hydration tracking?', subtitle: 'Choose the statement that is most accurate.', type: 'single-select', options: ['Drink water consistently (>2L/day)', 'Frequently forget to drink water during the day', 'Rely heavily on caffeinated or sugary beverages'] },
  { id: 'bodyResponse', step: 'Physiological & Body Composition Targets', title: 'How does your body typically respond to changes in diet and exercise?', subtitle: 'Everyone responds differently; this helps set expectations.', type: 'single-select', options: ['Lose/gain weight easily', 'Slow responder (takes weeks to see scale changes)', 'Fluctuates frequently based on water retention/stress'] },
  { id: 'progressIndicator', step: 'Physiological & Body Composition Targets', title: 'Beyond the scale, what qualitative indicator matters most to your progress?', subtitle: 'Choose the kind of progress you want to notice.', type: 'single-select', options: ['How clothes fit', 'Energy levels and daily vitality', 'Strength and physical performance gains', 'Mental clarity and stress relief'] },
  { id: 'consent', step: 'Privacy & Professional Oversight Consent', title: 'AI Plan Review & Professional Validation Consent', subtitle: 'VYTAL provides AI-generated workout and nutrition drafts. You have the option to submit these plans for review and approval by qualified fitness professionals before carrying a professional endorsement.', type: 'consent', consentText: 'I understand VYTAL provides fitness coaching, not medical diagnosis or treatment. I consent to VYTAL processing my physical measurements, workout logs, and nutritional data to generate personalized recommendations under these terms.' },
]
