/* Nutri Chapina customer portal — front-end prototype only.
   No authentication, clinical guidance, live grocery inventory, checkout,
   consultation availability, messaging or payment APIs are connected.
   LocalStorage persists NON-SENSITIVE demo state on this browser only. */
(() => {
  'use strict';
  const STORE = 'nutri-chapina-portal-demo-v1';
  const LANGUAGE_STORE = 'nutriChapinaLanguage';
  const storeKey=()=>STORE+'::'+(window.__ncAccount&&window.__ncAccount.email?String(window.__ncAccount.email).toLowerCase():'guest');
  function readState(key){try{return JSON.parse(localStorage.getItem(key)||'{}')||{}}catch(_){return{}}}
  const DAY_KEYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const SLOT_KEYS = ['breakfast','lunch','dinner'];
  const ingredients = {
    oats:['Rolled oats','Avena en hojuelas','grains'],milk:['Milk','Leche','dairy'],banana:['Banana','Banano','produce'],walnuts:['Walnuts','Nueces','pantry'],
    eggs:['Eggs','Huevos','protein'],bread:['Whole-grain bread','Pan integral','grains'],avocado:['Avocado','Aguacate','produce'],tomato:['Tomato','Tomate','produce'],
    yogurt:['Plain Greek yogurt','Yogur griego natural','dairy'],berries:['Mixed berries','Frutos rojos','produce'],granola:['Granola','Granola','grains'],
    chicken:['Chicken breast','Pechuga de pollo','protein'],rice:['Dry rice','Arroz seco','grains'],beans:['Black beans','Frijoles negros','pantry'],
    peppers:['Bell peppers','Chiles pimientos','produce'],spinach:['Spinach','Espinaca','produce'],tortilla:['Tortillas','Tortillas','grains'],
    turkey:['Cooked turkey breast','Pechuga de pavo cocida','protein'],lettuce:['Lettuce','Lechuga','produce'],quinoa:['Dry quinoa','Quinua seca','grains'],
    cucumber:['Cucumber','Pepino','produce'],lemon:['Lemon','Limón','produce'],onion:['Onion','Cebolla','produce'],
    salmon:['Salmon','Salmón','protein'],potato:['Potato','Papa','produce'],broccoli:['Broccoli','Brócoli','produce'],
    oliveoil:['Olive oil','Aceite de oliva','pantry'],tomatosauce:['Tomato sauce','Salsa de tomate','pantry'],
    pasta:['Whole-grain pasta','Pasta integral','grains'],cheese:['Cheese','Queso','dairy'],apple:['Apple','Manzana','produce'],
  };
  // Ingredient quantities are ILLUSTRATIVE recipe estimates per serving, not assessed dietary prescriptions.
  const recipes = {
    oats:{slot:'breakfast',en:'Overnight oats & banana',es:'Avena remojada con banano',emoji:'🥣',mins:10,desc:['A gentle, ready-ahead start','Un desayuno práctico que puedes dejar listo'],items:[['oats',60,'g'],['milk',200,'ml'],['banana',1,'unit'],['walnuts',15,'g']],nut:[530,18,79,10]},
    eggs:{slot:'breakfast',en:'Eggs & avocado toast',es:'Huevos con tostadas y aguacate',emoji:'🍳',mins:15,desc:['A simple savory favorite','Un desayuno salado y sencillo'],items:[['eggs',2,'unit'],['bread',2,'slice'],['avocado',.5,'unit'],['tomato',80,'g']],nut:[440,20,38,10]},
    yogurt:{slot:'breakfast',en:'Yogurt, berries & granola',es:'Yogur con frutas y granola',emoji:'🫐',mins:5,desc:['Fast, fresh, and flexible','Rápido, fresco y flexible'],items:[['yogurt',170,'g'],['berries',90,'g'],['granola',35,'g']],nut:[310,22,39,6]},
    chickenbowl:{slot:'lunch',en:'Chicken & rice bowl',es:'Tazón de pollo con arroz',emoji:'🥗',mins:25,desc:['Comforting, balanced ingredients','Ingredientes sabrosos y variados'],items:[['chicken',150,'g'],['rice',70,'g'],['beans',100,'g'],['peppers',80,'g'],['spinach',40,'g']],nut:[580,46,82,11]},
    turkeywrap:{slot:'lunch',en:'Turkey & avocado wrap',es:'Wrap de pavo con aguacate',emoji:'🌯',mins:15,desc:['Easy to take along','Práctico para llevar'],items:[['turkey',120,'g'],['tortilla',1,'unit'],['avocado',.3,'unit'],['lettuce',40,'g'],['tomato',50,'g']],nut:[350,31,32,6]},
    beanbowl:{slot:'lunch',en:'Black bean & quinoa bowl',es:'Tazón de frijoles y quinua',emoji:'🫘',mins:20,desc:['Flavorful plant-forward option','Una opción vegetal y sabrosa'],items:[['beans',170,'g'],['quinoa',70,'g'],['cucumber',80,'g'],['tomato',60,'g'],['lemon',.5,'unit']],nut:[510,25,89,20]},
    fajita:{slot:'dinner',en:'Family chicken fajitas',es:'Fajitas de pollo para la familia',emoji:'🌮',mins:30,desc:['One dinner, different plates','Una cena, diferentes platos'],items:[['chicken',160,'g'],['peppers',130,'g'],['onion',70,'g'],['tortilla',2,'unit'],['avocado',.25,'unit']],nut:[590,42,62,9]},
    salmon:{slot:'dinner',en:'Sheet-pan salmon & veggies',es:'Salmón y vegetales al horno',emoji:'🐟',mins:35,desc:['Easy cleanup, simple ingredients','Poca limpieza, ingredientes simples'],items:[['salmon',160,'g'],['potato',220,'g'],['broccoli',170,'g'],['oliveoil',1,'tbsp']],nut:[680,43,52,9]},
    chili:{slot:'dinner',en:'Cozy black bean chili',es:'Chili casero de frijoles negros',emoji:'🍲',mins:35,desc:['Warm and family-friendly','Reconfortante para compartir'],items:[['beans',190,'g'],['tomatosauce',130,'g'],['onion',70,'g'],['rice',60,'g']],nut:[530,22,96,18]},
    pasta:{slot:'dinner',en:'Turkey & spinach pasta',es:'Pasta con pavo y espinaca',emoji:'🍝',mins:30,desc:['An easy weeknight favorite','Una opción fácil para la semana'],items:[['pasta',85,'g'],['turkey',120,'g'],['spinach',60,'g'],['tomatosauce',110,'g'],['cheese',20,'g']],nut:[560,43,70,5]},
  };

  // Sample preparation instructions. Production recipes need dietitian review and tested ingredient amounts.
  const recipeSteps = {
    oats:{en:['Stir the oats and milk together in a covered bowl or jar.','Refrigerate for at least four hours or overnight, until the oats soften.','Top with sliced banana and walnuts just before eating.'],es:['Mezcla la avena con la leche en un recipiente o frasco con tapa.','Refrigera al menos cuatro horas o durante la noche, hasta que la avena se ablande.','Antes de comer, agrega el banano en rodajas y las nueces.']},
    eggs:{en:['Toast the whole-grain bread.','Cook the eggs to your preference, making sure they are fully cooked.','Slice the tomato and avocado. Serve them alongside the eggs and toast.'],es:['Tuesta el pan integral.','Cocina los huevos a tu gusto, asegurándote de que estén bien cocidos.','Corta el tomate y el aguacate y sírvelos con los huevos y las tostadas.']},
    yogurt:{en:['Spoon the Greek yogurt into a bowl.','Rinse the berries and arrange them over the yogurt.','Sprinkle the granola on top just before serving.'],es:['Coloca el yogur griego en un tazón.','Lava los frutos rojos y colócalos sobre el yogur.','Agrega la granola justo antes de servir.']},
    chickenbowl:{en:['Cook the rice according to the package directions.','Cook the chicken thoroughly and slice into bite-size pieces.','Cook the peppers until tender and warm the beans.','Serve the rice with chicken, beans, peppers, and fresh spinach.'],es:['Cocina el arroz según las instrucciones del empaque.','Cocina bien el pollo y córtalo en trozos pequeños.','Saltea los chiles pimientos hasta que estén suaves y calienta los frijoles.','Sirve el arroz con el pollo, los frijoles, los pimientos y la espinaca fresca.']},
    turkeywrap:{en:['Warm the tortilla briefly, if you prefer.','Layer the fully cooked turkey, lettuce, sliced tomato, and avocado on the tortilla.','Fold in the sides and roll tightly. Slice in half to serve.'],es:['Calienta brevemente la tortilla, si lo prefieres.','Coloca el pavo ya cocido, la lechuga, el tomate en rodajas y el aguacate sobre la tortilla.','Dobla los lados y enrolla bien. Parte por la mitad para servir.']},
    beanbowl:{en:['Rinse and cook the quinoa according to the package directions.','Warm the black beans and chop the cucumber and tomato.','Combine the quinoa, beans, and vegetables in a bowl.','Squeeze fresh lemon over the bowl before serving.'],es:['Enjuaga y cocina la quinua según las instrucciones del empaque.','Calienta los frijoles negros y corta el pepino y el tomate.','Combina la quinua, los frijoles y los vegetales en un tazón.','Exprime limón fresco por encima antes de servir.']},
    fajita:{en:['Slice the chicken, bell peppers, and onion into strips.','Cook the chicken thoroughly in a skillet, then cook the peppers and onion until tender.','Warm the tortillas and slice the avocado.','Serve the filling and avocado separately so each family member can build their own fajitas.'],es:['Corta el pollo, los chiles pimientos y la cebolla en tiras.','Cocina bien el pollo en una sartén; después cocina los pimientos y la cebolla hasta que estén suaves.','Calienta las tortillas y corta el aguacate.','Sirve el relleno y el aguacate por separado para que cada persona arme sus fajitas.']},
    salmon:{en:['Heat the oven to 400°F (200°C). Cut the potatoes into small pieces.','Toss potatoes with some olive oil and roast on a sheet pan for about 15 minutes.','Add the salmon and broccoli, coating them lightly with the remaining oil.','Roast until the salmon is thoroughly cooked and the potatoes are tender, about 15–20 minutes more.'],es:['Precalienta el horno a 200°C (400°F). Corta las papas en trozos pequeños.','Mezcla las papas con un poco de aceite de oliva y hornéalas en una bandeja durante unos 15 minutos.','Agrega el salmón y el brócoli, con un poco del aceite restante.','Hornea hasta que el salmón esté bien cocido y las papas estén suaves, unos 15–20 minutos más.']},
    chili:{en:['Cook the rice according to the package directions.','Chop the onion and cook in a saucepan until softened.','Add the black beans and tomato sauce; simmer for 15–20 minutes, adding a splash of water if needed.','Spoon the chili over the rice and serve warm.'],es:['Cocina el arroz según las instrucciones del empaque.','Pica la cebolla y cocínala en una olla hasta que esté suave.','Agrega los frijoles negros y la salsa de tomate; cocina a fuego lento de 15 a 20 minutos. Añade un poco de agua si hace falta.','Sirve el chili sobre el arroz, bien caliente.']},
    pasta:{en:['Cook the pasta according to the package directions, then drain.','Warm the fully cooked turkey pieces with the tomato sauce in a skillet.','Stir in the spinach until wilted.','Toss with the pasta and finish with the cheese.'],es:['Cocina la pasta según las instrucciones del empaque y escúrrela.','Calienta el pavo ya cocido con la salsa de tomate en una sartén.','Agrega la espinaca y mezcla hasta que se ablande.','Combina con la pasta y termina con el queso.']},
  };
  const defaultMeals = [
    {breakfast:'oats',lunch:'chickenbowl',dinner:'fajita'},
    {breakfast:'eggs',lunch:'turkeywrap',dinner:'salmon'},
    {breakfast:'yogurt',lunch:'beanbowl',dinner:'chili'},
    {breakfast:'oats',lunch:'chickenbowl',dinner:'pasta'},
    {breakfast:'eggs',lunch:'turkeywrap',dinner:'fajita'},
    {breakfast:'yogurt',lunch:'chickenbowl',dinner:'salmon'},
    {breakfast:'oats',lunch:'beanbowl',dinner:'chili'},
  ];
  const en={
    demo:'Interactive demo',navLabel:'YOUR SPACE',overview:'Overview',myPlan:'My plan',groceries:'Groceries',consultations:'Consultations',services:'My services',progress:'Progress',preferences:'Preferences',
    sideHelpTitle:'You are not on your own.',sideHelpCopy:'A caring professional connection is always part of the Nutri Chapina experience.',sideHelpLink:'See your support',reset:'Reset demo',backWebsite:'Back to website',
    greeting:'A healthier routine, made simpler.',greetingCopy:'Meals that work for your goals, groceries that feel organized, and support when you need it.',viewMenu:'View this week’s menu',imageTitle:'Real food. Real life.',imageSub:'Illustrative meals and menus',
    sampleNotice:'Sample account · “Marisol” · No real customer data',program:'Your program',digital:'28-day digital program',guided:'Guided nutrition support',weekTwo:'Week 2 of 4',sixMonth:'6-month support package',mealsLogged:'Meals logged',thisWeek:'This week',credits:'Consultation credits',creditsAvailable:'Available to schedule',freeIntro:'Free 15-min introduction',noPaidCredits:'No paid credits included',
    todaysMeals:'Your meals today',sampleToday:'Monday · sample menu',viewFullMenu:'Open meal planner',yourNextSteps:'Good things to do next',groceryReady:'Your grocery list is ready',groceryReadyDesc:'Built from the meals you selected. Review it before shopping.',reviewList:'Review list',
    timeWithDietitian:'Time with your dietitian',timeWithDietitianDesc:'Use your credits when you have questions or need guidance.',requestSession:'Request a session',introCallTitle:'Meet your dietitian',introCallDesc:'Your optional, complimentary 15-minute introduction is available.',introCall:'Explore introduction',
    demoPrivacy:'This is a design prototype. Sample meal choices are not personalized clinical advice. No orders, appointments, payments, or messages are submitted.',
    menuEyebrow:'YOUR MENU',menuTitle:'A flexible plan for real life.',menuSub:'Choose the meals that work for you. Changes are reflected in your grocery list.',familyDinner:'Dinner groceries include household servings',
    markDone:'Mark as eaten',markedDone:'Logged',swap:'Swap meal',recipeMinutes:'min',menuInfo:'Sample recipes and portions are illustrative, not individualized dietary recommendations. A licensed dietitian must validate live program content.',
    breakfast:'Breakfast',lunch:'Lunch',dinner:'Dinner',
    groceryEyebrow:'SHOPPING MADE SIMPLE',groceryTitle:'Your groceries, already organized.',grocerySub:'Choose a delivery rhythm and review your list before you shop. No retailer connection is active in this demo.',
    onceWeek:'Once a week',everyThree:'Every 3 days',daily:'Every day',delivery:'Delivery',deliveryPeriod:'Shopping period',household:'Household',groceryItems:'Items to review',itemsNeeded:'ingredients on your list',
    pantry:'Already in your pantry',pantryEmpty:'No pantry items marked yet.',removeFromList:'I have this',restore:'Add back',copyList:'Copy shopping list',copySuccess:'Shopping list copied',
    retailer:'Grocery store preference',storeUnlinked:'Preference only · no live prices or availability',checkout:'Retailer checkout (not connected)',storeNotice:'We will support an authorized retailer handoff after a provider integration is approved. Orders will always require customer confirmation.',
    needToShop:'Shopping list',groceryNote:'Quantities are recipe estimates, not retailer package sizes. Always review the cart for stock, substitutes, allergens, fees and prices.',
    produce:'Produce',protein:'Proteins',grains:'Grains & bread',dairy:'Dairy',pantryCat:'Pantry staples',unit:'item',slice:'slice',tbsp:'tbsp',
    consultationEyebrow:'PERSONAL SUPPORT',consultTitle:'Your time with your dietitian.',consultSub:'Book when guidance is useful—not because a calendar tells you to.',
    remaining:'Remaining credits',of:'of',creditRule:'1 credit = a sample 30-minute block',creditFlex:'Combine credits for a longer session, or spread them out as you need.',
    introDescription:'Every customer can request one complimentary 15-minute introductory conversation. It never uses a paid credit.',
    sessionForm:'Request a conversation',type:'Session type',paidSession:'Guided consultation',complimentary:'Complimentary introduction',duration:'Duration',preferredDate:'Preferred date',timeWindow:'Preferred time of day',morning:'Morning',afternoon:'Afternoon',evening:'Evening',
    requestOnly:'Save demo request',sessionNotice:'This stores an illustrative request only in this browser. It is not sent, scheduled, confirmed, or deducted from credits.',requests:'Your demo requests',noRequests:'No requests in this demo yet.',notSent:'Not sent · prototype only',
    paidOnly:'Paid consultations come with guided packages. You can still request your complimentary introduction.',needCredits:'This example does not have enough credits for that duration.',missingDate:'Choose a preferred date.',pastDate:'Choose a future date.',
    freeUsed:'Your sample introductory request is already recorded.',cancelRequest:'Remove demo request',buyCredits:'Additional credits',buyCreditsBody:'Future checkout integration will allow customers to buy additional consultation time. Nothing is sold here.',
    questions:'Quick questions between sessions',questionsBody:'Guided members may receive a limited allowance of short, focused questions. Complex or repeated needs are best addressed in a consultation. Messaging is not connected.',
    servicesEyebrow:'YOUR MEMBERSHIP',servicesTitle:'Support on your terms.',servicesSub:'The same thoughtful planning tools, with the level of dietitian involvement that suits you.',
    guidedPlanTitle:'Guided nutrition',guidedPlanDesc:'More hands-on, individualized menu development and follow-up from your dietitian.',digitalPlanTitle:'28-day digital menu',digitalPlanDesc:'A flexible, self-guided plan with menu options, grocery organization and meal tracking.',
    active:'Previewing now',previewTier:'Preview this service',serviceFeaturesDigital:['Flexible 28-day menu experience','Grocery lists and meal swaps','Meal and habit check-ins','Optional free 15-minute introduction'],
    serviceFeaturesGuided:['Individual menu planning with professional review','Flexible consultation time credits','Assistance with menus and groceries','Continued progress and follow-up'],
    packageDetails:'Sample guided package',packageDetailsBody:'Six months of guided support with six initial consultation credits. Credit rules, prices, and package terms are not finalized.',purchaseNotice:'Prices, membership purchases, and subscription management are not yet connected.',
    progressEyebrow:'SMALL STEPS COUNT',progressTitle:'Progress, without perfection.',progressSub:'Celebrate showing up. Track meal check-ins and how your week feels, without pressure to count every calorie.',
    completedMeals:'Meals checked in',weeklyConsistency:'Weekly check-ins',todayFeel:'How are you feeling about today?',feelGreat:'Great',feelGood:'Good',feelOkay:'Okay',feelTough:'A little tough',feelReset:'Need a reset',saveReflection:'Save reflection',
    celebrate:'Every small step matters.',celebrateBody:'The goal is a rhythm that works for your actual life—not a perfect score. If you need more personal guidance, you can schedule a conversation.',
    prefsEyebrow:'MAKE IT YOURS',prefsTitle:'Your household preferences.',prefsSub:'Help the planner fit your schedule, kitchen confidence, and grocery budget. These are demo settings saved only on this device.',
    minutes:'Cooking time for dinner',fifteen:'Up to 15 minutes',thirty:'Up to 30 minutes',fortyfive:'Up to 45 minutes',sixty:'Flexible / 60+ minutes',complexity:'Cooking confidence',beginner:'Beginner',comfortable:'Comfortable',advanced:'Experienced',
    householdSize:'Dinner servings / household size',budget:'Weekly household grocery budget',prefStore:'Preferred grocery provider',storeWalmart:'Walmart',storeInstacart:'Instacart',storeOther:'Other / not selected',
    cadence:'Grocery delivery rhythm',sharedDinner:'Dinner is a shared household meal',savePrefs:'Save preferences',saved:'Preferences saved locally',prefsNote:'Do not enter sensitive medical information into this demo. A real portal needs secure accounts, protected intake and consent before collecting health details.',
    reviewNutrition:'Ask about personalized guidance',modalSwap:'Choose another meal',modalSwapCopy:'Sample choices in this prototype. Live substitutions will be reviewed against your nutrition plan and household needs.',
    recipeDetails:'RECIPE DETAILS',openRecipe:'View recipe',openIngredients:'Ingredients & directions',recipeIngredients:'Ingredients',recipeDirections:'How to make it',recipeServing:'For 1 serving',recipeFamily:'For the household',recipeTime:'Estimated time',recipeServings:'Servings',recipeTip:'Sample quantities only. Your live plan will use dietitian-approved amounts. Review allergens and cook foods safely.',recipeOvernight:'Requires overnight chilling',nutTitle:'Estimated nutrition',nutPer:'per serving',nutCal:'Calories',nutPro:'Protein',nutCarb:'Carbohydrates',nutFib:'Fiber',nutVerified:'Verified values',nutUnverified:'Nutrition not yet verified for this recipe',nutNote:'Rough estimates for one serving, not medical advice. Your live plan will use dietitian-approved values.',closeRecipe:'Back to my plan',
    close:'Close',notConnected:'Not connected yet',notConnectedBody:'This is a front-end demo only. The developer must connect this action to the approved service before public launch.',
    bookingSaved:'Demo request saved locally (not sent)',requestRemoved:'Demo request removed',useAnother:'Choose an alternative',dayWord:'Day',unitAbbrev:'pc',introNoCredits:'Free · 0 credits',
    chooseTier:'Demo view',guidedShort:'Guided member',digitalShort:'Digital customer',loading:'Loading your space',noItems:'No items for this period',
    obTitle:'Welcome — let\'s set up your plan',obSub:'Three quick steps. You can change everything later in Preferences.',obStep1:'Your goals',obGoals:'What do you want from your plan? (pick any)',obGoalEnergy:'Steady energy',obGoalWeight:'Healthy weight',obGoalFamily:'Family-friendly meals',obGoalBudget:'Save on groceries',obCultural:'Food traditions to honor',obNext:'Continue',obBack:'Back',
    obStep2:'Your household & kitchen',obRequired:'Required',obOptional:'Optional',obShared:'Shared family meals',obBudget:'Weekly grocery budget ($)',obPicky:'Foods children avoid',obMealPrep:'Meal prep preferences',obConsent:'I understand this is general nutrition guidance, not medical advice',obNeedConsent:'Please tick the consent note to finish setup.',obStep3:'Foods & sensitivities',obLikes:'Foods you love (comma-separated)',obDislikes:'Foods to avoid (comma-separated)',obAllergies:'Allergies (comma-separated)',obFinish:'Finish setup',obDone:'Setup complete — welcome in!',
    svcChoose:'Choose plan',svcCurrent:'Current plan',svcMockNote:'Test mode: no real charge. Choosing creates a mock order you can simulate paying below.',svcSimPay:'Simulate payment',svcPaid:'Active',svcEnroll:'Your enrollments',svcIntro:'Includes a free 15-minute introduction',svcNoPlans:'No services published yet.',
    planCheck:'Mark eaten',planDone:'Eaten',planSwap:'Swap',planSwapTitle:'Choose an approved alternative',planSwapped:'Meal swapped',planSwapBlocked:'Blocked: conflicts with your recorded allergies',
    grocHave:'I have this',grocPantry:'Already at home',grocRange:'Shopping period',grocEmpty:'Nothing to buy for this period',
    shopTitle:'Shop this list at Walmart',shopReview:'Review quantities, skip what you do not need, then open your cart at Walmart. Nothing is purchased automatically — you confirm everything at Walmart.',shopOpen:'Open Walmart cart',shopUnavailable:'Walmart checkout is not switched on for this server yet. You can still copy your list above.',shopPreparing:'Preparing your Walmart cart…',shopAdjust:'Qty',shopSkip:'Skip',shopUnmapped:'Not yet available at Walmart — buy separately',shopAgain:'Shop again',
    progReflect:'Weekly reflection',progTotal:'Program check-ins',conWeeks:'Weeks',progMood:'How was your week?',progSave:'Save reflection',progSaved:'Reflection saved',progPast:'Past reflections',
    prefIntake:'Your foods & sensitivities',prefGoals:'Goals (comma-separated)',prefSaveIntake:'Save food profile',
    signIn:'Sign in',signUp:'Create account',email:'Email',password:'Password (10+ characters)',noAccount:'New here? Create an account',haveAccount:'Already have an account? Sign in',verifyNotice:'Account created. Check your email for the verification link, then sign in. (Staging: no real email is sent.)',authFail:'Sign in failed. Check your email and password.',regFail:'Could not create the account. Maybe it already exists.',signOut:'Sign out',sessExpired:'Session expired. Please sign in again.',authCheck:'Checking your session…',authFailed:'Could not reach your account',authFailedSub:'Check your connection and try again. Your records stay safe on the server.',authRetry:'Try again',forgotTitle:'Reset your password',forgotSub:'Enter your account email. If it exists, a reset link is on its way. (Staging: fetch the token from the debug outbox.)',forgotCta:'Send reset link',forgotDone:'If that address has an account, a reset link was sent. It expires in one hour.',resetTitle:'Choose a new password',resetCta:'Set new password',resetDone:'Password updated. Sign in with your new password.',verifyTitle:'Verify your email',verifyToken:'Verification token',verifyCta:'Verify',verifyDone:'Email verified. You can sign in now.',verifyExpired:'That link is expired or already used. Request a new one below.',resendCta:'Resend verification email',resentDone:'If that address needs verification, a new link was sent.',unverifiedGo:'Please verify your email first. Request a new link below.',consultationCredits:'Consultation credits',noPlanYet:'No meal plan assigned yet.',prefSubServer:'Household details saved to your account. They shape your plan, groceries, and servings.',noPlanYet:'No meal plan assigned yet.',noPlanBody:'Explore available programs or contact your dietitian. Your plan will appear here once assigned.',viewPlans:'View programs',noGrocYet:'No grocery list yet.',ovActive:'Active',ovNone:'Not assigned',footLive:'Signed-in staging account. Your data comes from the shared database.',
    conCredits:'Consultation credits',conAvail:'available',conHeld:'reserved',conUsed:'used',conIntroOk:'Free 15-minute introduction available',conIntroUsed:'Introduction already redeemed',conBook:'Book a consultation',conKind:'Type',conPaid:'Paid consultation',conIntroFree:'Free introduction (15 min)',conDur:'Duration',conProv:'Dietitian',conFrom:'From',conTo:'To',conFind:'Find times',conSlots:'Available times',conNoSlots:'No times in this range — try other dates.',conReserve:'Reserve',conNeed:'credits',conAfter:'left after booking',conUpcoming:'Upcoming',conHistory:'History',conCancel:'Cancel',conResched:'Change time…',conPickNew:'Choose a new time for',conPickCancel:'Keep current time',conNone:'No appointments yet.',conNotes:'Messages',conLocal:'Times shown in your local time.',conBooked:'Reserved — see you then!',conCancelled:'Canceled — credits released.',conMoved:'Moved to the new time.',conNoCredits:'Not enough credits for that length.',conTopup:'Need more time? Add credits in My services.',conMin:'min',stRequested:'Requested',stConfirmed:'Confirmed',stCompleted:'Completed',stCanceled:'Canceled',stNoShow:'Missed',conPast:'Past',messages:'Messages',msgTitle:'Messages with your care team.',msgSub:'Product help is a conversation. Nutrition questions get one careful answer — deeper topics belong in a consultation.',msgNew:'New message',msgTopic:'Topic',msgBody:'Message',msgSend:'Send',msgSupport:'Product support',msgQuestion:'Nutrition question',msgOpen:'Open',msgAnswered:'Answered',msgClosed:'Closed',msgNeedsCon:'Needs consultation',msgReply:'Reply',msgBack:'All messages',msgNoThreads:'No messages yet.',msgQNote:'Questions are submit-and-wait: a dietitian answers once or routes you to a consultation. This keeps nutrition advice personal and safe — there is no open chat here.',msgQBlocked:'Replies are closed on question threads. Book a consultation to continue.',msgBookCta:'Book a consultation',msgSummary:'Visit summary',msgGoals:'Follow-up goals',msgViewSummary:'View summary',msgNoSummary:'No shared summary yet.',msgSent:'Message sent.',msgThreadOpened:'Message sent — we will reply here.'
  };
  const es={
    demo:'Demostración interactiva',navLabel:'TU ESPACIO',overview:'Inicio',myPlan:'Mi menú',groceries:'Compras',consultations:'Consultas',services:'Mis servicios',progress:'Mi progreso',preferences:'Preferencias',
    sideHelpTitle:'No estás sola en esto.',sideHelpCopy:'En Nutri Chapina siempre hay una persona que se interesa por tu bienestar.',sideHelpLink:'Ver mi acompañamiento',reset:'Reiniciar demo',backWebsite:'Volver al sitio',
    greeting:'Comer mejor, con menos complicaciones.',greetingCopy:'Comidas que se adaptan a tus metas, compras más organizadas y apoyo cuando lo necesites.',viewMenu:'Ver el menú de esta semana',imageTitle:'Comida real. Vida real.',imageSub:'Comidas y menús ilustrativos',
    sampleNotice:'Cuenta de ejemplo · “Marisol” · Sin datos reales',program:'Tu programa',digital:'Programa digital de 28 días',guided:'Acompañamiento nutricional',weekTwo:'Semana 2 de 4',sixMonth:'Paquete de acompañamiento de 6 meses',mealsLogged:'Comidas registradas',thisWeek:'Esta semana',credits:'Créditos de consulta',creditsAvailable:'Disponibles para agendar',freeIntro:'Presentación gratuita de 15 min',noPaidCredits:'No incluye créditos pagados',
    todaysMeals:'Tus comidas de hoy',sampleToday:'Lunes · menú de ejemplo',viewFullMenu:'Abrir mi menú',yourNextSteps:'Tus siguientes pasos',groceryReady:'Tu lista de compras está lista',groceryReadyDesc:'Organizada según las comidas que elegiste. Revísala antes de comprar.',reviewList:'Revisar lista',
    timeWithDietitian:'Tiempo con tu nutricionista',timeWithDietitianDesc:'Usa tus créditos cuando tengas preguntas o necesites orientación.',requestSession:'Solicitar consulta',introCallTitle:'Conoce a tu nutricionista',introCallDesc:'Tienes disponible una presentación opcional y gratuita de 15 minutos.',introCall:'Conocer la opción',
    demoPrivacy:'Este es un prototipo. Los menús de ejemplo no son recomendaciones clínicas personalizadas. No se envían compras, citas, pagos ni mensajes.',
    menuEyebrow:'TU MENÚ',menuTitle:'Un menú flexible para tu vida.',menuSub:'Elige las comidas que se adapten a ti. Los cambios se reflejan en tu lista de compras.',familyDinner:'Las compras de la cena incluyen porciones para la familia',
    markDone:'Marcar como consumida',markedDone:'Registrada',swap:'Cambiar comida',recipeMinutes:'min',menuInfo:'Las recetas y porciones son ejemplos, no recomendaciones nutricionales individualizadas. El contenido final requiere validación profesional.',
    breakfast:'Desayuno',lunch:'Almuerzo',dinner:'Cena',
    groceryEyebrow:'COMPRAS SIN COMPLICACIONES',groceryTitle:'Tus compras, ya organizadas.',grocerySub:'Elige cada cuánto quieres recibir tus compras y revisa la lista. Este demo no está conectado con supermercados.',
    onceWeek:'Una vez por semana',everyThree:'Cada 3 días',daily:'Todos los días',delivery:'Entrega',deliveryPeriod:'Período de compras',household:'Hogar',groceryItems:'Productos por revisar',itemsNeeded:'ingredientes en tu lista',
    pantry:'Ya tengo en casa',pantryEmpty:'Todavía no has marcado productos que ya tienes.',removeFromList:'Ya lo tengo',restore:'Agregar de nuevo',copyList:'Copiar lista de compras',copySuccess:'Lista de compras copiada',
    retailer:'Supermercado preferido',storeUnlinked:'Solo preferencia · sin precios ni inventario en vivo',checkout:'Comprar en el supermercado (no conectado)',storeNotice:'Cuando haya una integración autorizada, podrás revisar la compra en el supermercado. La confirmación final siempre será tuya.',
    needToShop:'Lista de compras',groceryNote:'Las cantidades son estimaciones de recetas, no empaques de supermercado. Revisa existencias, sustituciones, alérgenos, tarifas y precios.',
    produce:'Frutas y vegetales',protein:'Proteínas',grains:'Granos y pan',dairy:'Lácteos',pantryCat:'Productos de despensa',unit:'unidad',slice:'rebanada',tbsp:'cda.',
    consultationEyebrow:'APOYO PERSONAL',consultTitle:'Tu espacio con tu nutricionista.',consultSub:'Agenda cuando necesites orientación, no por obligación de un calendario.',
    remaining:'Créditos disponibles',of:'de',creditRule:'1 crédito = bloque de ejemplo de 30 min',creditFlex:'Puedes combinar créditos para una sesión más larga o distribuirlos según tus necesidades.',
    introDescription:'Todas las personas pueden solicitar una charla de presentación de 15 minutos sin costo. No consume créditos pagados.',
    sessionForm:'Solicitar una conversación',type:'Tipo de sesión',paidSession:'Consulta de acompañamiento',complimentary:'Presentación gratuita',duration:'Duración',preferredDate:'Fecha preferida',timeWindow:'Horario preferido',morning:'Mañana',afternoon:'Tarde',evening:'Noche',
    requestOnly:'Guardar solicitud de prueba',sessionNotice:'Esta solicitud ilustrativa solo se guarda en tu navegador. No se envía, agenda ni confirma; tampoco consume créditos.',requests:'Solicitudes de prueba',noRequests:'Todavía no hay solicitudes de prueba.',notSent:'Sin enviar · solo demostración',
    paidOnly:'Las consultas pagadas forman parte de los paquetes con acompañamiento. Aún puedes solicitar tu presentación gratuita.',needCredits:'No hay créditos suficientes en este ejemplo para esa duración.',missingDate:'Selecciona una fecha.',pastDate:'Selecciona una fecha futura.',
    freeUsed:'Ya registraste una solicitud de presentación en este ejemplo.',cancelRequest:'Eliminar solicitud de prueba',buyCredits:'Créditos adicionales',buyCreditsBody:'Una futura integración permitirá comprar más tiempo de consulta. Aquí no se realiza ningún cobro.',
    questions:'Preguntas breves entre consultas',questionsBody:'Los planes con acompañamiento pueden incluir algunas preguntas cortas. Para temas complejos o repetidos, conviene una consulta. La mensajería aún no está conectada.',
    servicesEyebrow:'TU SERVICIO',servicesTitle:'Acompañamiento a tu manera.',servicesSub:'Las mismas herramientas prácticas, con el nivel de atención profesional que necesitas.',
    guidedPlanTitle:'Acompañamiento nutricional',guidedPlanDesc:'Más apoyo personal para desarrollar tu menú y dar seguimiento con tu nutricionista.',digitalPlanTitle:'Menú digital de 28 días',digitalPlanDesc:'Un programa autoguiado con opciones de comidas, compras organizadas y registro de hábitos.',
    active:'Vista actual',previewTier:'Ver este servicio',serviceFeaturesDigital:['Menú flexible de 28 días','Listas de compras y cambios de comidas','Registro sencillo de comidas y hábitos','Presentación gratuita y opcional de 15 minutos'],
    serviceFeaturesGuided:['Planificación individual con revisión profesional','Créditos flexibles para consultas','Ayuda con menús y compras','Seguimiento de hábitos y avances'],
    packageDetails:'Ejemplo de paquete con acompañamiento',packageDetailsBody:'Seis meses de acompañamiento con seis créditos iniciales. Las reglas, precios y términos todavía están por definirse.',purchaseNotice:'Los precios, compras y suscripciones todavía no están conectados.',
    progressEyebrow:'CADA PASO CUENTA',progressTitle:'Avanzar sin buscar la perfección.',progressSub:'Celebra tu constancia. Registra tus comidas y cómo te sentiste, sin la presión de contar cada caloría.',
    completedMeals:'Comidas registradas',weeklyConsistency:'Constancia semanal',todayFeel:'¿Cómo te sentiste hoy?',feelGreat:'Muy bien',feelGood:'Bien',feelOkay:'Regular',feelTough:'Un poco difícil',feelReset:'Necesito retomar',saveReflection:'Guardar reflexión',
    celebrate:'Cada pequeño paso importa.',celebrateBody:'La meta es encontrar una rutina que encaje con tu vida, no obtener una puntuación perfecta. Si necesitas orientación, puedes agendar una conversación.',
    prefsEyebrow:'A TU MEDIDA',prefsTitle:'Preferencias de tu hogar.',prefsSub:'Ayuda a adaptar el menú a tu tiempo, experiencia en la cocina y presupuesto. Estas preferencias se guardan solo en tu dispositivo.',
    minutes:'Tiempo para preparar la cena',fifteen:'Hasta 15 minutos',thirty:'Hasta 30 minutos',fortyfive:'Hasta 45 minutos',sixty:'Flexible / 60+ minutos',complexity:'Experiencia cocinando',beginner:'Principiante',comfortable:'Me desenvuelvo bien',advanced:'Tengo experiencia',
    householdSize:'Porciones para la cena / tamaño del hogar',budget:'Presupuesto semanal de compras del hogar',prefStore:'Supermercado preferido',storeWalmart:'Walmart',storeInstacart:'Instacart',storeOther:'Otro / sin seleccionar',
    cadence:'Frecuencia de entregas',sharedDinner:'La cena es una comida familiar',savePrefs:'Guardar preferencias',saved:'Preferencias guardadas en este dispositivo',prefsNote:'No ingreses datos médicos sensibles en este demo. El portal real necesitará cuentas seguras, consentimiento y formularios protegidos.',
    reviewNutrition:'Consultar sobre orientación personal',modalSwap:'Elige otra comida',modalSwapCopy:'Opciones ilustrativas. En la versión real, los cambios deberán ajustarse al plan nutricional y a las necesidades del hogar.',
    recipeDetails:'DETALLE DE LA RECETA',openRecipe:'Ver receta',openIngredients:'Ingredientes y preparación',recipeIngredients:'Ingredientes',recipeDirections:'Cómo prepararlo',recipeServing:'Para 1 porción',recipeFamily:'Para toda la familia',recipeTime:'Tiempo estimado',recipeServings:'Porciones',recipeTip:'Las cantidades son ejemplos. Tu plan real tendrá porciones aprobadas por la nutricionista. Revisa los alérgenos y cocina los alimentos de forma segura.',recipeOvernight:'Se deja reposar toda la noche',nutTitle:'Nutrición estimada',nutPer:'por porción',nutCal:'Calorías',nutPro:'Proteína',nutCarb:'Carbohidratos',nutFib:'Fibra',nutVerified:'Valores verificados',nutUnverified:'Nutrición aún sin verificar para esta receta',nutNote:'Valores aproximados por porción, no es consejo médico. Tu plan real usará valores aprobados por la nutricionista.',closeRecipe:'Volver a mi menú',
    close:'Cerrar',notConnected:'Todavía no está conectado',notConnectedBody:'Este es solo un prototipo visual y funcional. El desarrollador debe conectar esta opción al servicio autorizado antes del lanzamiento.',
    bookingSaved:'Solicitud de prueba guardada (no se envió)',requestRemoved:'Solicitud de prueba eliminada',useAnother:'Elegir alternativa',dayWord:'Día',unitAbbrev:'unid.',introNoCredits:'Gratis · 0 créditos',
    chooseTier:'Vista de prueba',guidedShort:'Con acompañamiento',digitalShort:'Cliente de menú digital',loading:'Cargando tu espacio',noItems:'No hay productos para este período',
    obTitle:'Bienvenida: preparemos tu plan',obSub:'Tres pasos rápidos. Podrás cambiar todo en Preferencias.',obStep1:'Tus metas',obGoals:'¿Qué quieres lograr? (elige las que quieras)',obGoalEnergy:'Energía estable',obGoalWeight:'Peso saludable',obGoalFamily:'Comidas familiares',obGoalBudget:'Ahorrar en compras',obCultural:'Tradiciones que honrar',obNext:'Continuar',obBack:'Atrás',
    obStep2:'Tu hogar y tu cocina',obRequired:'Obligatorio',obOptional:'Opcional',obShared:'Comidas familiares compartidas',obBudget:'Presupuesto semanal ($)',obPicky:'Comidas que los niños evitan',obMealPrep:'Preferencias de preparación',obConsent:'Entiendo que esto es orientación nutricional general, no consejo médico',obNeedConsent:'Marca el aviso para terminar.',obStep3:'Comidas y sensibilidades',obLikes:'Comidas que te encantan (separadas por comas)',obDislikes:'Comidas a evitar (separadas por comas)',obAllergies:'Alergias (separadas por comas)',obFinish:'Terminar',obDone:'Listo — bienvenida.',
    svcChoose:'Elegir plan',svcCurrent:'Plan actual',svcMockNote:'Modo de prueba: sin cargos reales. Al elegir se crea una orden ficticia que puedes simular pagar abajo.',svcSimPay:'Simular pago',svcPaid:'Activo',svcEnroll:'Tus inscripciones',svcIntro:'Incluye presentación gratuita de 15 minutos',svcNoPlans:'Aún no hay servicios publicados.',
    planCheck:'Marcar consumida',planDone:'Consumida',planSwap:'Cambiar',planSwapTitle:'Elige una alternativa aprobada',planSwapped:'Comida actualizada',planSwapBlocked:'Bloqueado: choca con tus alergias registradas',
    grocHave:'Ya lo tengo',grocPantry:'Ya en casa',grocRange:'Período de compras',grocEmpty:'Nada que comprar en este período',
    shopTitle:'Comprar esta lista en Walmart',shopReview:'Revisa las cantidades, omite lo que no necesites y abre tu carrito en Walmart. No se compra nada automáticamente — tú confirmas todo en Walmart.',shopOpen:'Abrir carrito en Walmart',shopUnavailable:'La compra en Walmart aún no está activada en este servidor. Puedes copiar tu lista arriba.',shopPreparing:'Preparando tu carrito de Walmart…',shopAdjust:'Cant.',shopSkip:'Omitir',shopUnmapped:'Aún no disponible en Walmart — compra por separado',shopAgain:'Comprar de nuevo',
    progReflect:'Reflexión semanal',progTotal:'Registros del programa',conWeeks:'Semanas',progMood:'¿Cómo estuvo tu semana?',progSave:'Guardar reflexión',progSaved:'Reflexión guardada',progPast:'Reflexiones pasadas',
    prefIntake:'Tus comidas y sensibilidades',prefGoals:'Metas (separadas por comas)',prefSaveIntake:'Guardar perfil',
    signIn:'Entrar',signUp:'Crear cuenta',email:'Correo',password:'Contraseña (10+ caracteres)',noAccount:'¿Nueva aquí? Crea una cuenta',haveAccount:'¿Ya tienes cuenta? Entra',verifyNotice:'Cuenta creada. Revisa tu correo para el enlace de verificación y entra. (En staging no se envía correo real.)',authFail:'No se pudo entrar. Revisa tu correo y contraseña.',regFail:'No se pudo crear la cuenta. Quizá ya existe.',signOut:'Cerrar sesión',sessExpired:'Tu sesión venció. Entra de nuevo.',authCheck:'Comprobando tu sesión…',authFailed:'No pudimos acceder a tu cuenta',authFailedSub:'Revisa tu conexión e inténtalo de nuevo. Tus datos siguen a salvo en el servidor.',authRetry:'Reintentar',forgotTitle:'Restablece tu contraseña',forgotSub:'Escribe el correo de tu cuenta. Si existe, un enlace va en camino. (En staging, obtén el token del buzón de depuración.)',forgotCta:'Enviar enlace',forgotDone:'Si esa dirección tiene cuenta, se envió un enlace. Vence en una hora.',resetTitle:'Elige una contraseña nueva',resetCta:'Guardar contraseña',resetDone:'Contraseña actualizada. Entra con tu contraseña nueva.',verifyTitle:'Verifica tu correo',verifyToken:'Token de verificación',verifyCta:'Verificar',verifyDone:'Correo verificado. Ya puedes entrar.',verifyExpired:'Ese enlace venció o ya fue usado. Pide uno nuevo abajo.',resendCta:'Reenviar correo de verificación',resentDone:'Si esa dirección necesita verificación, se envió un enlace nuevo.',unverifiedGo:'Primero verifica tu correo. Pide un enlace nuevo abajo.',consultationCredits:'Créditos de consulta',noPlanYet:'Aún no tienes menú asignado.',prefSubServer:'Datos del hogar guardados en tu cuenta. Definen tu plan, compras y porciones.',noPlanYet:'Aún no tienes menú asignado.',noPlanBody:'Explora los programas disponibles o contacta a tu nutricionista. Tu plan aparecerá aquí cuando sea asignado.',viewPlans:'Ver programas',noGrocYet:'Aún no hay lista de compras.',ovActive:'Activo',ovNone:'Sin asignar',footLive:'Cuenta de staging activa. Tus datos vienen de la base compartida.',
    conCredits:'Créditos de consulta',conAvail:'disponibles',conHeld:'reservados',conUsed:'usados',conIntroOk:'Presentación gratuita de 15 min disponible',conIntroUsed:'Presentación ya utilizada',conBook:'Agendar una consulta',conKind:'Tipo',conPaid:'Consulta pagada',conIntroFree:'Presentación gratuita (15 min)',conDur:'Duración',conProv:'Nutricionista',conFrom:'Desde',conTo:'Hasta',conFind:'Buscar horarios',conSlots:'Horarios disponibles',conNoSlots:'Sin horarios en este rango — prueba otras fechas.',conReserve:'Reservar',conNeed:'créditos',conAfter:'restantes tras reservar',conUpcoming:'Próximas',conHistory:'Historial',conCancel:'Cancelar',conResched:'Cambiar hora…',conPickNew:'Elige una nueva hora para',conPickCancel:'Mantener hora actual',conNone:'Aún no hay citas.',conNotes:'Mensajes',conLocal:'Horarios en tu hora local.',conBooked:'¡Reservada — nos vemos pronto!',conCancelled:'Cancelada — créditos liberados.',conMoved:'Cambiada a la nueva hora.',conNoCredits:'Créditos insuficientes para esa duración.',conTopup:'¿Necesitas más tiempo? Agrega créditos en Mis servicios.',conMin:'min',stRequested:'Solicitada',stConfirmed:'Confirmada',stCompleted:'Completada',stCanceled:'Cancelada',stNoShow:'No asistió',conPast:'Anteriores',messages:'Mensajes',msgTitle:'Mensajes con tu equipo.',msgSub:'La ayuda con el producto es una conversación. Las preguntas de nutrición reciben una respuesta cuidadosa — los temas profundos van en consulta.',msgNew:'Nuevo mensaje',msgTopic:'Tema',msgBody:'Mensaje',msgSend:'Enviar',msgSupport:'Soporte del producto',msgQuestion:'Pregunta de nutrición',msgOpen:'Abierto',msgAnswered:'Respondido',msgClosed:'Cerrado',msgNeedsCon:'Requiere consulta',msgReply:'Responder',msgBack:'Todos los mensajes',msgNoThreads:'Aún no hay mensajes.',msgQNote:'Las preguntas se envían y esperan: la nutricionista responde una vez o te deriva a consulta. Así el consejo sigue siendo personal y seguro — aquí no hay chat abierto.',msgQBlocked:'Las respuestas están cerradas en preguntas. Agenda una consulta para continuar.',msgBookCta:'Agendar consulta',msgSummary:'Resumen de visita',msgGoals:'Metas de seguimiento',msgViewSummary:'Ver resumen',msgNoSummary:'Aún no hay resumen compartido.',msgSent:'Mensaje enviado.',msgThreadOpened:'Mensaje enviado — te responderemos aquí.',
  };
  const initial = () => ({mode:'guided',route:'overview',obStep:1,day:0,cadence:'weekly',segment:0,meals:JSON.parse(JSON.stringify(defaultMeals)),done:{},pantry:['oliveoil'],checked:{},requests:[],mood:{},household:3,cookingTime:'30',complexity:'comfortable',budget:120,store:'other',sidebarOpen:false});
  let loaded=readState(storeKey()); try { if(!window.__ncAccount&&Object.keys(loaded).length===0){loaded=Object.assign(readState(STORE),loaded);} } catch(_){}
  let state=Object.assign(initial(),loaded);
  state.meals=Array.isArray(state.meals)&&state.meals.length===7?state.meals:JSON.parse(JSON.stringify(defaultMeals));
  state.done=state.done||{};state.pantry=Array.isArray(state.pantry)?state.pantry:[];state.checked=state.checked||{};
  state.requests=Array.isArray(state.requests)?state.requests:[];state.mood=state.mood||{};
  try{const qp=new URLSearchParams(location.search);const prod=qp.get('product');if(prod==='digital'||prod==='guided')state.productInterest=prod;const rt=qp.get('route');if((rt==='login'||rt==='register')&&!window.__ncAccount)state.route=rt;}catch(_){}
  let lang='en'; try { lang=localStorage.getItem(LANGUAGE_STORE)||((navigator.language||'en').toLowerCase().startsWith('es')?'es':'en'); } catch(_){}
  if(!['en','es'].includes(lang))lang='en';
  let modal=null, toastTimer=null;
  const t=k=>(lang==='es'?es:en)[k]??en[k]??k;
  const pick=(a,b)=>lang==='es'?b:a;
  const esc=s=>String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const icon=(name)=>{
    const paths={
      home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z"/>',
      calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
      food:'<path d="M4 2v7a3 3 0 0 0 6 0V2M7 2v19M19 21V3a6 6 0 0 0-5 6v5h5"/>',
      basket:'<path d="m4 10 3-6m13 6-3-6M2 10h20l-2 11H4zM9 14v4m6-4v4"/>',
      heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
      chart:'<path d="M4 20V12m6 8V6m6 14v-9m4 9V3"/>',
      settings:'<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="M4.8 9.2 3.5 7l2.3-2.3L8 6a8 8 0 0 1 2.2-.9L11 2h2l.8 3.1A8 8 0 0 1 16 6l2.2-1.3L20.5 7l-1.3 2.2a8 8 0 0 1 .9 2.2L23 12v2l-2.9.8a8 8 0 0 1-.9 2.2l1.3 2.2-2.3 2.3L16 20a8 8 0 0 1-2.2.9L13 24h-2l-.8-3.1A8 8 0 0 1 8 20l-2.2 1.3-2.3-2.3 1.3-2.2a8 8 0 0 1-.9-2.2L1 14v-2l2.9-.8a8 8 0 0 1 .9-2Z" transform="translate(0 -1) scale(.94)"/>',
      arrow:'<path d="M5 12h14m-7-7 7 7-7 7"/>',check:'<path d="m5 12 4 4L19 6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      chat:'<path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 8.6 8.6 0 0 1-4-.9L3 21l1.9-5A8.6 8.6 0 0 1 4 12a8.5 8.5 0 0 1 17-.5Z"/>',
      menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',close:'<path d="M5 5 19 19M19 5 5 19"/>',
      spark:'<path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z"/>',
      leaf:'<path d="M20 4C11 4 5 7 5 14a6 6 0 0 0 6 6c7 0 10-8 9-16ZM4 21c2-6 6-9 12-13"/>',
      lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
      mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m3 6 9 7 9-7"/>',
      help:'<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2.5-3 5m0 3h.01"/>',
      refresh:'<path d="M20 6v5h-5M4 18v-5h5"/><path d="M5 11a7 7 0 0 1 12-4l3 4M4 13l3 4a7 7 0 0 0 12-4"/>',
      minus:'<path d="M5 12h14"/>',plus:'<path d="M12 5v14M5 12h14"/>',
    };
    return `<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||paths.leaf}</svg>`;
  };
  const save=()=>{try{const copy={...state};delete copy.sidebarOpen;localStorage.setItem(storeKey(),JSON.stringify(copy));}catch(_){}};
  const recipeName=id=>pick(recipes[id]?.en||'',recipes[id]?.es||'');
  const mealCount=()=>Object.values(state.done).filter(Boolean).length;
  const credits=()=>state.mode==='guided'?3:0;
  const dayName=i=>lang==='es'?['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'][i]:DAY_KEYS[i];
  const dayLong=i=>lang==='es'?['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'][i]:['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][i];
  const unitName=(unit,n)=>unit==='unit'?t('unitAbbrev'):unit==='slice'?t('slice')+(lang==='en'&&n!==1?'s':''):unit==='tbsp'?t('tbsp'):unit;
  const fmt=(value,unit)=>{const val=Math.round(value*100)/100; return `${val.toLocaleString(lang==='es'?'es-US':'en-US',{maximumFractionDigits:2})} ${unitName(unit,val)}`;};
  const routes=[['overview','home'],['myPlan','food'],['groceries','basket'],['consultations','calendar'],['messages','mail'],['services','heart'],['progress','chart'],['preferences','settings']];
  const periods=()=>state.cadence==='weekly'?[{start:0,end:7,label:pick('Monday – Sunday','Lunes – domingo')}]:state.cadence==='three'?[{start:0,end:3,label:pick('Mon – Wed','Lun – mié')},{start:3,end:6,label:pick('Thu – Sat','Jue – sáb')},{start:6,end:7,label:pick('Sunday','Domingo')}]:Array.from({length:7},(_,i)=>({start:i,end:i+1,label:dayLong(i)}));
  const groceriesFor=(period)=>{const agg={};for(let d=period.start;d<period.end;d++)for(const slot of SLOT_KEYS){const recipe=recipes[state.meals[d]?.[slot]];if(!recipe)continue;const servings=slot==='dinner'?Math.max(1,Math.min(12,Number(state.household)||1)):1;for(const [id,amount,unit]of recipe.items){if(!agg[id])agg[id]={id,amount:0,unit,category:ingredients[id][2]};agg[id].amount+=amount*servings;}}return Object.values(agg);};
  const doneOfDay=d=>SLOT_KEYS.filter(slot=>state.done[`${d}-${slot}`]).length;
  const today=()=>state.day;
  const mealFigure=(slot,id)=>`<div class="meal-illustration ${slot}">${recipes[id]?.emoji||'🍽️'}</div>`;
  const btn=(text,route,style='')=>`<button class="btn ${style}" data-route="${route}">${esc(text)} ${icon('arrow')}</button>`;
  const header=()=>`<div class="mobile-overlay ${state.sidebarOpen?'open':''}" data-action="close-sidebar"></div><aside class="sidebar ${state.sidebarOpen?'open':''}" id="sidebar">
      <a class="brand" href="/" aria-label="Nutri Chapina"><img src="assets/nutri-chapina-leaf-mark.svg" alt="">Nutri Chapina</a>
      <div class="side-kicker">${t('navLabel')}</div><nav class="navgroup" aria-label="${t('navLabel')}">
      ${routes.map(([key,ic])=>`<button class="nav-item ${state.route===key?'active':''}" data-route="${key}" ${state.route===key?'aria-current="page"':''}>${icon(ic)} ${t(key)}</button>`).join('')}
      </nav><div class="sidebar-lower"><div class="side-help"><div class="mini">${pick('A little encouragement','Un poco de ánimo')}</div><strong>${t('sideHelpTitle')}</strong><p>${t('sideHelpCopy')}</p><button data-route="consultations">${t('sideHelpLink')} →</button></div>
      <div class="side-footer"><a href="/">← ${t('backWebsite')}</a>${window.__ncAccount?'':`<div><button data-action="reset">${t('reset')}</button></div>`}</div></div></aside>
      <main class="main"><header class="topbar"><div class="crumb"><button class="hamburger" data-action="toggle-sidebar" aria-label="${pick('Open menu','Abrir menú')}">${icon('menu')}</button><span>Nutri Chapina</span><span>›</span><b>${t(state.route)}</b></div><div class="top-actions">${window.__ncAccount?'':`<span class="demo-pill">${t('demo')}</span>`}${window.__ncAccount?`<span class="demo-pill">${esc(window.__ncAccount.email)}</span><button class="demo-pill" data-action="go-logout" style="cursor:pointer;border:0">${t('signOut')}</button>`:`<button class="demo-pill" data-action="go-login" style="cursor:pointer;border:0">${t('signIn')}</button>`}<div class="lang" role="group" aria-label="${pick('Language','Idioma')}"><button data-lang="en" aria-pressed="${lang==='en'}" lang="en">EN</button><button data-lang="es" aria-pressed="${lang==='es'}" lang="es">ES</button></div><div class="avatar" title="${window.__ncAccount?esc(window.__ncAccount.email):'Marisol'}">${window.__ncAccount?esc(String(window.__ncAccount.email||'M').charAt(0).toUpperCase()):'M'}</div></div></header><div class="content">`;
  const footer=()=>window.__ncAccount?`<p class="demo-ribbon">${t('footLive')}</p></div></main>`:`<p class="demo-ribbon"><strong>${t('demo')}</strong> · ${t('demoPrivacy')}</p></div></main>`;
  const stat=(label,value,desc,ic)=>`<div class="card stat"><div><div class="label">${label}</div><strong>${value}</strong><div class="meta">${desc}</div></div><div class="stat-icon">${icon(ic)}</div></div>`;
  const overview=()=>{const day=0;return `<section class="welcome"><div class="welcome-copy"><p class="eyebrow">${pick('WELCOME TO YOUR SPACE','BIENVENIDA A TU ESPACIO')}</p><h1>${t('greeting')}</h1><p>${t('greetingCopy')}</p>${btn(t('viewMenu'),'myPlan')}</div><div class="welcome-visual"><img src="assets/hero-balanced-meal.webp" alt="${pick('A balanced bowl with chicken, rice and vegetables','Tazón con pollo, arroz y vegetales')}"><div class="image-note"><strong>${t('imageTitle')}</strong><span>${t('imageSub')}</span></div></div></section>
    <div class="stats">${stat(t('program'),state.mode==='guided'?t('guided'):t('digital'),state.mode==='guided'?t('sixMonth'):t('weekTwo'),'leaf')}${stat(t('mealsLogged'),`${mealCount()} / 21`,t('thisWeek'),'check')}${stat(t('credits'),state.mode==='guided'?String(credits()):'15 min',state.mode==='guided'?t('creditsAvailable'):t('freeIntro'),'calendar')}</div>
    <div class="section-grid"><section class="card section-card"><div class="card-head"><div><h2>${t('todaysMeals')}</h2><p>${t('sampleToday')}</p></div><button class="inline-link" data-route="myPlan">${t('viewFullMenu')} ${icon('arrow')}</button></div>
    ${SLOT_KEYS.map(slot=>{const id=state.meals[day][slot];return `<div class="meal-item">${mealFigure(slot,id)}<div><div class="slot-label">${t(slot)}</div><div class="meal-title">${recipeName(id)}</div><div class="meal-sub">${recipes[id].mins} ${t('recipeMinutes')}${slot==='dinner'?' · '+state.household+' '+pick('servings','porciones'):''}</div></div><button class="inline-link" data-action="go-menu-day" data-day="0">${t('swap')} ${icon('arrow')}</button></div>`;}).join('')}
    </section><section class="card section-card"><div class="card-head"><div><h2>${t('yourNextSteps')}</h2><p>${pick('A little less to think about','Menos cosas de qué preocuparte')}</p></div></div><div class="next-list">
    <div class="next-item"><span class="next-icon">${icon('basket')}</span><div><strong>${t('groceryReady')}</strong><p>${t('groceryReadyDesc')}</p><button class="inline-link" data-route="groceries">${t('reviewList')} →</button></div></div>
    <div class="next-item"><span class="next-icon">${icon('chat')}</span><div><strong>${state.mode==='guided'?t('timeWithDietitian'):t('introCallTitle')}</strong><p>${state.mode==='guided'?t('timeWithDietitianDesc'):t('introCallDesc')}</p><button class="inline-link" data-route="consultations">${state.mode==='guided'?t('requestSession'):t('introCall')} →</button></div></div>
    </div></section></div><div class="note-panel">${icon('heart')} <b>${pick('A real dietitian. A practical approach.','Una nutricionista de verdad. Un enfoque práctico.')}</b> ${pick('This portal is designed to make everyday decisions easier while keeping your relationship with your dietitian at the center.','Este portal busca simplificar las decisiones del día a día, sin perder la cercanía con tu nutricionista.')}</div>`;};
  const menu=()=>window.__ncPlan?serverMenu():`<div class="page-head"><div><p class="eyebrow">${t('menuEyebrow')}</p><h1>${t('menuTitle')}</h1><p class="sub">${t('menuSub')}</p></div><button class="btn btn-light" data-route="groceries">${icon('basket')} ${t('reviewList')}</button></div>
    <div class="daystrip" role="group" aria-label="${t('thisWeek')}">${DAY_KEYS.map((_,d)=>`<button class="daybtn ${state.day===d?'active':''}" data-action="day" data-day="${d}" aria-pressed="${state.day===d}"><span>${dayName(d)}</span><strong>${d+1}</strong><span class="dot"><span style="width:${doneOfDay(d)/3*100}%"></span></span></button>`).join('')}</div>
    <div class="split"><section class="menu-cards">${SLOT_KEYS.map(slot=>{const id=state.meals[state.day][slot];const r=recipes[id];const isDone=!!state.done[`${state.day}-${slot}`];return `<div class="card menu-card"><button class="meal-figure-button" data-action="view-recipe" data-id="${id}" data-slot="${slot}" aria-label="${t('openRecipe')}: ${esc(recipeName(id))}">${mealFigure(slot,id)}</button><div class="menu-details"><div class="slot-label">${t(slot)}</div><button class="recipe-title-button" data-action="view-recipe" data-id="${id}" data-slot="${slot}"><strong>${esc(recipeName(id))}</strong></button><span class="muted">${r.mins} ${t('recipeMinutes')} · ${slot==='dinner'?state.household:1} ${pick('serving(s)','porción(es)')}</span><button class="recipe-open-link" data-action="view-recipe" data-id="${id}" data-slot="${slot}">${t('openIngredients')} ${icon('arrow')}</button></div><div class="menu-actions"><button class="inline-link" data-action="swap" data-slot="${slot}">${t('swap')} ${icon('refresh')}</button><button class="check-chip ${isDone?'done':''}" data-action="check-meal" data-slot="${slot}">${isDone?icon('check'):icon('plus')} ${isDone?t('markedDone'):t('markDone')}</button></div></div>`;}).join('')}</section>
    <aside class="card card-pad"><p class="eyebrow">${pick('YOUR KITCHEN, YOUR PACE','TU COCINA, A TU RITMO')}</p><h2 class="section-title">${pick('Meals that fit your household.','Comidas para tu hogar.')}</h2><p class="sub" style="margin:14px 0 19px;font-size:13px">${pick('Breakfast and lunch are planned for you. Dinner includes the household servings you set in your preferences.','El desayuno y el almuerzo están pensados para ti. La cena incluye las porciones que indicaste para tu familia.')}</p>
    <span class="badge">${state.household} ${pick('dinner servings','porciones para cena')}</span><div class="muted-divider"></div><p class="small muted">${t('familyDinner')}</p><button class="inline-link" data-route="preferences">${t('preferences')} ${icon('arrow')}</button><div class="muted-divider"></div><p class="tiny muted">${t('menuInfo')}</p></aside></div>`;
  const groupedGrocery=(items)=>{const order=['produce','protein','grains','dairy','pantry'];const labels={produce:'produce',protein:'protein',grains:'grains',dairy:'dairy',pantry:'pantryCat'};return order.map(category=>{const rows=items.filter(x=>x.category===category&&!state.pantry.includes(x.id));if(!rows.length)return '';return `<section class="shopping-group"><h3>${t(labels[category])}</h3>${rows.map(row=>{const chk=`${state.cadence}-${state.segment}-${row.id}`;return `<div class="shopping-row"><label><input type="checkbox" data-action="checked-grocery" data-id="${esc(chk)}" ${state.checked[chk]?'checked':''}><span>${esc(ingredients[row.id][lang==='es'?1:0])}</span></label><span class="qty">${fmt(row.amount,row.unit)}</span><button class="pantry-btn" data-action="pantry-add" data-id="${row.id}">${t('removeFromList')}</button></div>`;}).join('')}</section>`;}).join('');};
  const groceries=()=>{if(window.__ncPlan)return serverGroceries();const chunks=periods();state.segment=Math.min(Math.max(0,state.segment),chunks.length-1);const period=chunks[state.segment],items=groceriesFor(period),need=items.filter(x=>!state.pantry.includes(x.id));return `<div class="page-head"><div><p class="eyebrow">${t('groceryEyebrow')}</p><h1>${t('groceryTitle')}</h1><p class="sub">${t('grocerySub')}</p></div><button class="btn btn-light" data-route="preferences">${icon('settings')} ${t('preferences')}</button></div><div class="card card-pad" style="margin-bottom:19px"><div class="card-head"><h2>${pick('How often do you want groceries?','¿Cada cuánto prefieres recibir compras?')}</h2></div><div class="pill-group">${[['weekly','onceWeek'],['three','everyThree'],['daily','daily']].map(([key,label])=>`<button class="pill ${state.cadence===key?'selected':''}" data-action="cadence" data-val="${key}" aria-pressed="${state.cadence===key}">${t(label)}</button>`).join('')}</div></div>
    <div class="split"><section class="card card-pad"><div class="card-head"><div><h2>${t('needToShop')}</h2><p>${need.length} ${t('itemsNeeded')}</p></div><span class="badge badge-neutral">${t('delivery')} ${state.segment+1}/${chunks.length}</span></div><div class="pill-group" style="margin-bottom:20px">${chunks.map((p,i)=>`<button class="pill ${state.segment===i?'selected':''}" data-action="segment" data-val="${i}">${p.label}</button>`).join('')}</div>
    ${need.length?groupedGrocery(items):`<div class="empty">${t('noItems')}</div>`}<p class="tiny muted">${t('groceryNote')}</p><button class="btn btn-light" data-action="copy-groceries">${icon('basket')} ${t('copyList')}</button></section>
    <aside><div class="shopping-summary"><p class="eyebrow">${t('retailer')}</p><strong>${state.store==='walmart'?'Walmart':state.store==='instacart'?'Instacart':t('storeOther')}</strong><p>${t('storeUnlinked')}</p><button class="inline-link" data-route="preferences">${pick('Change preference','Cambiar preferencia')} ${icon('arrow')}</button><button class="btn" data-action="unconnected">${t('checkout')}</button><div class="info-bullet">${icon('lock')} <span>${t('storeNotice')}</span></div></div>
    <div class="card card-pad" style="margin-top:19px"><div class="card-head"><h2>${t('pantry')}</h2></div>${state.pantry.length?state.pantry.map(id=>`<div class="shopping-row"><span class="small">${esc(ingredients[id]?.[lang==='es'?1:0]||id)}</span><button class="pantry-btn" data-action="pantry-remove" data-id="${id}">${t('restore')}</button></div>`).join(''):`<div class="empty">${t('pantryEmpty')}</div>`}</div></aside></div>`;};
  const consultations=()=>{const isGuided=state.mode==='guided';const hasFree=state.requests.some(r=>r.type==='intro');return `<div class="page-head"><div><p class="eyebrow">${t('consultationEyebrow')}</p><h1>${t('consultTitle')}</h1><p class="sub">${t('consultSub')}</p></div><button class="btn btn-light" data-action="credits-info">${icon('plus')} ${t('buyCredits')}</button></div>
    <div class="split"><section><div class="credit-box" style="margin-bottom:19px"><p class="eyebrow">${isGuided?t('remaining'):t('freeIntro')}</p><div class="credit-num">${isGuided?'3':'15'}<span style="font:400 16px var(--sans);color:#60745c"> ${isGuided?`${t('of')} 6`:'min'}</span></div>${isGuided?`<div class="meter"><span style="width:50%"></span></div><p class="small muted">${t('creditRule')}<br>${t('creditFlex')}</p>`:`<p class="small muted">${t('noPaidCredits')}</p>`}</div>
    <div class="card card-pad"><h2 class="section-title">${t('sessionForm')}</h2><p class="sub" style="margin:10px 0 23px">${t('introDescription')}</p><form id="request-form"><div class="field"><label for="session-type">${t('type')}</label><select id="session-type" name="session-type"><option value="intro">${t('complimentary')} · 15 ${t('recipeMinutes')}</option>${isGuided?`<option value="paid">${t('paidSession')}</option>`:''}</select></div>
    <div class="field" id="duration-wrap" hidden><label for="session-duration">${t('duration')}</label><select id="session-duration" name="session-duration"><option value="30">30 ${t('recipeMinutes')} · 1 ${pick('credit','crédito')}</option><option value="60">60 ${t('recipeMinutes')} · 2 ${pick('credits','créditos')}</option><option value="90">90 ${t('recipeMinutes')} · 3 ${pick('credits','créditos')}</option></select></div>
    <div class="fields-two"><div class="field"><label for="session-date">${t('preferredDate')}</label><input id="session-date" name="session-date" type="date" required></div><div class="field"><label for="session-window">${t('timeWindow')}</label><select id="session-window" name="session-window"><option value="morning">${t('morning')}</option><option value="afternoon">${t('afternoon')}</option><option value="evening">${t('evening')}</option></select></div></div><button class="btn" type="submit">${icon('calendar')} ${t('requestOnly')}</button><p class="tiny muted" style="margin:14px 0 0">${t('sessionNotice')}</p></form></div></section>
    <aside><div class="card card-pad"><div class="card-head"><h2>${t('requests')}</h2></div>${state.requests.length?state.requests.map((r,i)=>`<div class="request-card"><strong>${r.type==='intro'?t('complimentary'):t('paidSession')} · ${r.duration} ${t('recipeMinutes')}</strong>${esc(r.date)} · ${t(r.window)}<br><span class="muted">${t('notSent')}</span><br><button class="inline-link" data-action="remove-request" data-index="${i}" style="margin-top:6px">${t('cancelRequest')}</button></div>`).join(''):`<div class="empty">${t('noRequests')}</div>`}</div>
    <div class="card card-pad" style="margin-top:19px"><h2 class="section-title">${t('questions')}</h2><p class="sub" style="margin:13px 0">${t('questionsBody')}</p><span class="badge badge-neutral">${t('notConnected')}</span></div></aside></div>`;};
  const services=()=>`<div class="page-head"><div><p class="eyebrow">${t('servicesEyebrow')}</p><h1>${t('servicesTitle')}</h1><p class="sub">${t('servicesSub')}</p></div></div>
    <div class="split" style="grid-template-columns:repeat(2,minmax(0,1fr))"><section class="card service-card ${state.mode==='digital'?'active':''}"><p class="eyebrow">${pick('SELF-GUIDED','AUTOGUIADO')}</p><h2>${t('digitalPlanTitle')}</h2><p>${t('digitalPlanDesc')}</p><div class="service-points">${t('serviceFeaturesDigital').map(s=>`<div>${icon('check')} ${s}</div>`).join('')}</div><button class="btn ${state.mode==='digital'?'btn-light':''}" data-action="switch-tier" data-mode="digital">${state.mode==='digital'?t('active'):t('previewTier')}</button></section>
    <section class="card service-card ${state.mode==='guided'?'active':''}"><p class="eyebrow">${pick('DIETITIAN-LED','CON NUTRICIONISTA')}</p><h2>${t('guidedPlanTitle')}</h2><p>${t('guidedPlanDesc')}</p><div class="service-points">${t('serviceFeaturesGuided').map(s=>`<div>${icon('check')} ${s}</div>`).join('')}</div><button class="btn ${state.mode==='guided'?'btn-light':''}" data-action="switch-tier" data-mode="guided">${state.mode==='guided'?t('active'):t('previewTier')}</button></section></div>
    <div class="note-panel"><strong>${t('packageDetails')}</strong><br>${t('packageDetailsBody')}<br><br>${t('purchaseNotice')}</div>`;
  const progress=()=>{const completed=mealCount();return `<div class="page-head"><div><p class="eyebrow">${t('progressEyebrow')}</p><h1>${t('progressTitle')}</h1><p class="sub">${t('progressSub')}</p></div></div><div class="stats">${stat(t('completedMeals'),`${completed} / 21`,t('thisWeek'),'check')}${stat(t('weeklyConsistency'),`${Math.round(completed/21*100)}%`,pick('Check-ins across 7 days','Registros en 7 días'),'chart')}${stat(t('program'),state.mode==='guided'?t('guided'):t('digital'),t('weekTwo'),'heart')}</div>
    <div class="split"><section class="card card-pad"><div class="card-head"><h2>${t('weeklyConsistency')}</h2></div><div class="progress-grid">${DAY_KEYS.map((d,i)=>`<div class="progress-day"><b>${dayName(i)}</b><div class="vertical-meter"><span style="height:${doneOfDay(i)/3*100}%"></span></div><small>${doneOfDay(i)}/3</small></div>`).join('')}</div><div class="muted-divider"></div><p class="tiny muted">${pick('Your meal check-ins update here when you mark meals in My plan.','Tus registros aparecen aquí cuando marcas comidas en Mi menú.')}</p><button class="inline-link" data-route="myPlan">${t('myPlan')} ${icon('arrow')}</button></section>
    <aside><div class="card card-pad"><h2 class="section-title">${t('todayFeel')}</h2><p class="sub" style="margin:10px 0 20px">${pick('A little reflection can help you notice your patterns.','Reflexionar un momento te ayuda a reconocer tus hábitos.')}</p><div class="mood-options">${[['great','feelGreat'],['good','feelGood'],['okay','feelOkay'],['tough','feelTough'],['reset','feelReset']].map(([val,key])=>`<button class="mood-btn ${state.mood[state.day]===val?'selected':''}" data-action="mood" data-mood="${val}">${t(key)}</button>`).join('')}</div></div><div class="shopping-summary" style="margin-top:20px;background:#ecefe8"><strong>${t('celebrate')}</strong><p>${t('celebrateBody')}</p><button class="inline-link" data-route="consultations">${t('requestSession')} ${icon('arrow')}</button></div></aside></div>`;};
  const options=(vals,current)=>vals.map(([value,title])=>`<option value="${value}" ${String(current)===String(value)?'selected':''}>${title}</option>`).join('');
  const preferences=()=>`<div class="page-head"><div><p class="eyebrow">${t('prefsEyebrow')}</p><h1>${t('prefsTitle')}</h1><p class="sub">${t('prefsSub')}</p></div></div><div class="split"><section class="card card-pad"><form id="preferences-form" class="profile-grid"><div class="field"><label for="p-time">${t('minutes')}</label><select id="p-time" name="time">${options([['15',t('fifteen')],['30',t('thirty')],['45',t('fortyfive')],['60',t('sixty')]],state.cookingTime)}</select></div><div class="field"><label for="p-skill">${t('complexity')}</label><select id="p-skill" name="skill">${options([['beginner',t('beginner')],['comfortable',t('comfortable')],['advanced',t('advanced')]],state.complexity)}</select></div>
    <div class="field"><label for="p-household">${t('householdSize')}</label><input id="p-household" name="household" type="number" min="1" max="12" value="${esc(state.household)}" required></div><div class="field"><label for="p-budget">${t('budget')} ($)</label><input id="p-budget" name="budget" type="number" min="1" max="5000" value="${esc(state.budget)}" required></div>
    <div class="field"><label for="p-store">${t('prefStore')}</label><select id="p-store" name="store">${options([['other',t('storeOther')],['walmart','Walmart'],['instacart','Instacart']],state.store)}</select></div><div class="field"><label for="p-cadence">${t('cadence')}</label><select id="p-cadence" name="cadence">${options([['weekly',t('onceWeek')],['three',t('everyThree')],['daily',t('daily')]],state.cadence)}</select></div><div class="wide"><button class="btn" type="submit">${icon('check')} ${t('savePrefs')}</button><p class="danger-note">${icon('lock')} ${t('prefsNote')}</p></div></form></section><aside><div class="shopping-summary"><p class="eyebrow">${pick('WHY WE ASK','¿POR QUÉ LO PREGUNTAMOS?')}</p><strong>${pick('A plan that fits your life.','Un plan que se adapta a tu vida.')}</strong><p>${pick('Your cooking time, kitchen confidence, household size, and budget guide the future meal-planning agent. In this prototype, dinner servings update your grocery quantities immediately.','Tu tiempo, experiencia en la cocina, tamaño del hogar y presupuesto orientarán al futuro planificador. En este prototipo, las porciones para la cena modifican las cantidades de compras.')}</p><div class="info-bullet">${icon('heart')}<span>${pick('The individual client receives nutrition guidance; the household preferences help the meals work for everyone.','La orientación nutricional es para la persona principal; las preferencias del hogar ayudan a que las comidas funcionen para todos.')}</span></div></div></aside></div>`;

  const recipeModal=()=>{
    const id=modal.id, slot=modal.slot, r=recipes[id];
    if(!r || r.slot!==slot) return '';
    const household=slot==='dinner'?Math.max(1,Math.min(12,Number(state.household)||1)):1;
    const showFamily=household>1;
    const count=(showFamily&&modal.scope==='household')?household:1;
    const steps=(recipeSteps[id]||{})[lang]||[];
    return `<div class="modal-shade" id="modal-overlay"><div class="modal recipe-modal" role="dialog" aria-modal="true" aria-labelledby="recipe-heading">
      <div class="modal-head"><span class="eyebrow recipe-eyebrow">${t('recipeDetails')}</span><div class="recipe-modal-tools"><div class="lang" role="group" aria-label="${pick('Recipe language','Idioma de la receta')}"><button data-lang="en" aria-pressed="${lang==='en'}" lang="en">EN</button><button data-lang="es" aria-pressed="${lang==='es'}" lang="es">ES</button></div><button class="close" data-action="close-modal" aria-label="${t('close')}">×</button></div></div>
      <div class="recipe-hero">${mealFigure(slot,id)}<div><p class="slot-label">${t(slot)} · ${dayLong(state.day)}</p><h2 id="recipe-heading">${esc(recipeName(id))}</h2><p class="recipe-blurb">${esc(pick(r.desc[0],r.desc[1]))}</p><div class="recipe-meta"><span>${icon('clock')} ${r.mins} ${t('recipeMinutes')}</span><span>${icon('food')} ${count} ${pick(count===1?'serving':'servings',count===1?'porción':'porciones')}</span></div></div></div>
      <div class="recipe-body"><div class="recipe-section-head"><h3>${t('recipeIngredients')}</h3>${showFamily?`<div class="servings-toggle" role="group" aria-label="${t('recipeServings')}"><button data-action="recipe-servings" data-scope="single" aria-pressed="${count===1}">${t('recipeServing')}</button><button data-action="recipe-servings" data-scope="household" aria-pressed="${count!==1}">${t('recipeFamily')} (${household})</button></div>`:`<span class="recipe-portion-note">1 ${pick('serving','porción')}</span>`}</div>
      <ul class="recipe-ingredients">${r.items.map(([ingredient,qty,unit])=>`<li><span>${esc(ingredients[ingredient][lang==='es'?1:0])}</span><strong>${fmt(qty*count,unit)}</strong></li>`).join('')}</ul>
      <h3 class="nutrition-head">${t('nutTitle')} <span class="recipe-portion-note">${t('nutPer')}</span></h3>
      <div class="nutrition-grid"><div class="nutrition-cell"><strong>${r.nut[0]} kcal</strong><span>${t('nutCal')}</span></div><div class="nutrition-cell"><strong>${r.nut[1]} g</strong><span>${t('nutPro')}</span></div><div class="nutrition-cell"><strong>${r.nut[2]} g</strong><span>${t('nutCarb')}</span></div><div class="nutrition-cell"><strong>${r.nut[3]} g</strong><span>${t('nutFib')}</span></div></div>
      <p class="nutrition-note">${t('nutNote')}</p>
      <h3>${t('recipeDirections')}</h3><ol class="recipe-steps">${steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol>
      <div class="recipe-disclaimer">${icon('help')}<span>${t('recipeTip')}</span></div></div>
      <div class="recipe-footer"><button class="btn btn-light" data-action="recipe-swap" data-slot="${slot}">${icon('refresh')} ${t('swap')}</button><button class="btn" data-action="recipe-groceries">${icon('basket')} ${t('reviewList')}</button></div>
    </div></div>`;
  };
  const modalHTML=()=>{if(!modal)return '';if(modal.type==='server-recipe')return serverRecipeModal(modal.rev);if(modal.type==='server-swap')return serverSwapModal();if(modal.type==='server-summary')return serverSummaryModal();if(modal.type==='recipe')return recipeModal();if(modal.type==='swap')return `<div class="modal-shade" id="modal-overlay"><div class="modal" role="dialog" aria-modal="true" aria-label="${t('modalSwap')}"><div class="modal-head"><h2>${t('modalSwap')}</h2><button class="close" data-action="close-modal" aria-label="${t('close')}">×</button></div><p class="sub" style="margin:12px 0 21px">${t('modalSwapCopy')}</p>${Object.entries(recipes).filter(([id,r])=>r.slot===modal.slot).map(([id,r])=>`<button class="swap-option" data-action="choose-recipe" data-id="${id}">${mealFigure(modal.slot,id)}<span><strong>${recipeName(id)}</strong><small>${r.mins} ${t('recipeMinutes')} · ${esc(pick(r.desc[0],r.desc[1]))}</small></span>${state.meals[state.day][modal.slot]===id?icon('check'):''}</button>`).join('')}</div></div>`;
    return `<div class="modal-shade" id="modal-overlay"><div class="modal" role="dialog" aria-modal="true" aria-label="${t('notConnected')}"><div class="modal-head"><h2>${modal.type==='credits'?t('buyCredits'):t('notConnected')}</h2><button class="close" data-action="close-modal" aria-label="${t('close')}">×</button></div><p class="sub" style="margin:18px 0">${modal.type==='credits'?t('buyCreditsBody'):t('notConnectedBody')}</p><button class="btn btn-light" data-action="close-modal">${t('close')}</button></div></div>`;};
  const pages={overview:(...a)=>window.__ncAccount?serverOverview():overview(...a),onboarding,login,register,verify:verifyView,forgot:(()=>forgot()),resetpw:(()=>resetpw()),myPlan:(...a)=>window.__ncAccount?(window.__ncPlan?serverMenu():(window.__ncReady?noPlanView():loadingView())):menu(...a),groceries:(...a)=>window.__ncAccount?(window.__ncPlan?serverGroceries():(window.__ncReady?noPlanGroceries():loadingView())):groceries(...a),consultations:(...a)=>window.__ncAccount?serverConsult():consultations(...a),messages:(...a)=>window.__ncAccount?serverMessages():messagesDemo(...a),services:(...a)=>window.__ncAccount?serverServices():services(...a),progress:(...a)=>window.__ncAccount?serverProgress():progress(...a),preferences:(...a)=>window.__ncAccount?serverPreferences():preferences(...a)};
  function render(){document.documentElement.lang=lang;if(window.__ncAuthState==='pending'){document.title='Nutri Chapina';document.getElementById('app').innerHTML=authShell('pending');return;}if(window.__ncAuthState==='failed'){document.title='Nutri Chapina';document.getElementById('app').innerHTML=authShell('failed');return;}document.title=`${t(state.route)} · Nutri Chapina`;document.getElementById('app').innerHTML=`<div class="app">${header()}${(pages[state.route]||overview)()}${footer()}</div>${modalHTML()}`;const date=document.getElementById('session-date');if(date){const x=new Date();x.setHours(12,0,0,0);date.min=`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;} }
  function toast(s){const node=document.getElementById('toast');node.textContent=s;node.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('show'),3000);}
  function setRoute(route){if(!pages[route])return;state.route=route;state.sidebarOpen=false;modal=null;save();render();window.scrollTo({top:0,behavior:'instant'});}
  document.addEventListener('click',async e=>{const el=e.target.closest('button');if(!el)return;
    if(el.dataset.lang){lang=el.dataset.lang;try{localStorage.setItem(LANGUAGE_STORE,lang);}catch(_){} render();return;}
    if(el.dataset.route){setRoute(el.dataset.route);return;}
    const action=el.dataset.action;if(!action)return;
    if(action==='toggle-sidebar'){state.sidebarOpen=!state.sidebarOpen;render();return;}
    if(action==='close-sidebar'){state.sidebarOpen=false;render();return;}
    if(action==='reset'){if(confirm(pick('Reset all demo changes on this device?','¿Reiniciar todos los cambios de esta demostración?'))){state=initial();save();render();toast(pick('Demo reset','Demo reiniciada'));}return;}
    if(action==='day'||action==='go-menu-day'){state.day=Number(el.dataset.day);if(action==='go-menu-day')state.route='myPlan';save();render();return;}
    if(action==='view-server-recipe'){modal={type:'server-recipe',rev:el.dataset.id};render();return;}
    if(action==='srv-day'){window.__ncDay=Number(el.dataset.day)||1;render();return;}
    if(action==='srv-week'){const w=Number(el.dataset.week)||1;window.__ncWeek=w;const days=srvDays();const wd=days.filter(d=>d>(w-1)*7&&d<=w*7);window.__ncDay=wd.length?wd[0]:days[0];render();return;}
    if(action==='view-recipe'){
      const id=el.dataset.id,slot=el.dataset.slot;
      if(!recipes[id]||recipes[id].slot!==slot)return;
      modal={type:'recipe',id,slot,scope:'single'};render();return;
    }
    if(action==='recipe-servings'){
      if(modal?.type!=='recipe')return;
      modal.scope=el.dataset.scope==='household'?'household':'single';render();return;
    }
    if(action==='recipe-swap'){
      if(modal?.type!=='recipe')return;
      modal={type:'swap',slot:modal.slot};render();return;
    }
    if(action==='recipe-groceries'){setRoute('groceries');return;}
    if(action==='swap'){modal={type:'swap',slot:el.dataset.slot};render();return;}
    if(action==='choose-recipe'){const id=el.dataset.id;const slot=modal?.slot;if(!recipes[id]||recipes[id].slot!==slot)return;state.meals[state.day][slot]=id;delete state.done[`${state.day}-${slot}`];state.checked={};modal=null;save();render();toast(pick('Meal updated · grocery list refreshed','Comida actualizada · lista de compras renovada'));return;}
    if(action==='check-meal'){const key=`${state.day}-${el.dataset.slot}`;state.done[key]=!state.done[key];save();render();return;}
    if(action==='cadence'){state.cadence=el.dataset.val;state.segment=0;state.checked={};save();render();return;}
    if(action==='segment'){state.segment=Number(el.dataset.val);save();render();return;}
    if(action==='pantry-add'){if(!state.pantry.includes(el.dataset.id))state.pantry.push(el.dataset.id);save();render();return;}
    if(action==='pantry-remove'){state.pantry=state.pantry.filter(id=>id!==el.dataset.id);save();render();return;}
    if(action==='copy-groceries'){const p=periods()[state.segment],items=groceriesFor(p).filter(v=>!state.pantry.includes(v.id));const lines=[`Nutri Chapina · ${p.label}`,...items.map(x=>`${ingredients[x.id][lang==='es'?1:0]} — ${fmt(x.amount,x.unit)}`)];const value=lines.join('\n');try{await navigator.clipboard.writeText(value);}catch(_){const a=document.createElement('textarea');a.value=value;document.body.append(a);a.select();document.execCommand('copy');a.remove();}toast(t('copySuccess'));return;}
    if(action==='unconnected'){modal={type:'notConnected'};render();return;}
    if(action==='credits-info'){modal={type:'credits'};render();return;}
    if(action==='close-modal'){modal=null;render();return;}
    if(action==='go-login'){state.route='login';modal=null;save();render();return;}
    if(action==='auth-retry'){modal=null;probeAccount().then(()=>refreshServerState());return;}
    if(action==='go-logout'){try{try{clearTimeout(obSaveTimer);await pushObDraft();}catch(_){}purgeLegacyDrafts();save();try{await sj('/api/v1/auth/logout',{method:'POST'})}catch(e){}window.__ncAccount=null;window.__ncPlan=null;window.__ncIntake=null;window.__ncIntakeDraft=null;window.__ncPending=null;window.__ncGroceries=null;ncClearAll();const keep=readState(storeKey());state=Object.assign(initial(),keep);state.route='overview';state.obStep=1;window.__ncIntakeDraft=null;save();render();return;}catch(e){try{render()}catch(_){}return;}}
    if(action==='go-register'){state.route='register';modal=null;save();render();return;}
    if(action==='go-verify'){state.route='verify';modal=null;save();render();return;}
    if(action==='go-forgot'){state.route='forgot';modal=null;save();render();return;}
    if(action==='ob-goal'){const d=obDraft();const v=el.dataset.val;const ci=document.getElementById('ob-cultural');if(ci)d.cultural=ci.value;const ix=d.goals.indexOf(v);if(ix>=0)d.goals.splice(ix,1);else d.goals.push(v);persistObDraft();render();return;}
    if(action==='ob-next'){const st=Number(el.dataset.step)||1;const d=obDraft();
      if(st===1){const ci=document.getElementById('ob-cultural');d.cultural=ci?ci.value:'';}
      if(st===2){const gv=id=>{const n=document.getElementById(id);return n?n.value:''};d.household=gv('ob-household');d.time=gv('ob-time');d.skill=gv('ob-skill');d.store=gv('ob-store');d.cadence=gv('ob-cadence');d.budget=gv('ob-budget');d.sharedMeals=gv('ob-shared');}
      try{
      if(st===1){const r1=await sj('/api/v1/me/intake',{method:'PUT',body:JSON.stringify({goals:d.goals,cultural_prefs:d.cultural})});if(!r1.ok)throw 0;}
      if(st===2){const hhBody={household_size:Math.max(1,Math.min(20,Number(d.household)||3)),shared_dinner:true,cooking_minutes:[15,30,45,60].includes(Number(d.time))?Number(d.time):30,skill:['beginner','comfortable','advanced'].includes(d.skill)?d.skill:'comfortable',budget_minor:d.budget===''?(window.__ncPlan&&window.__ncPlan.household?window.__ncPlan.household.budget_minor:null):Math.max(0,Math.min(500000,Math.round(Number(d.budget)*100))),store:String(d.store||'other').slice(0,64),delivery_cadence:['weekly','three','daily'].includes(d.cadence)?d.cadence:'weekly'};const r2=await sj('/api/v1/me/household',{method:'PUT',body:JSON.stringify(hhBody)});const r3=await sj('/api/v1/me/intake',{method:'PUT',body:JSON.stringify({shared_meals:d.sharedMeals})});if(!r2.ok||!r3.ok)throw 0;}
      }catch(e){toast(pick('Could not save. Try again.','No se pudo guardar. Inténtalo de nuevo.'));return;}
      state.obStep=Math.min(3,st+1);persistObDraft();save();render();return;}
    if(action==='ob-back'){try{clearTimeout(obSaveTimer);await pushObDraft();}catch(_){}state.obStep=Math.max(1,(state.obStep||2)-1);save();render();return;}
    if(action==='ob-finish'){const d=obDraft();const gv=id=>{const n=document.getElementById(id);return n?n.value:''};
      d.likes=gv('ob-likes');d.dislikes=gv('ob-dislikes');d.allergies=gv('ob-allergies');d.picky=gv('ob-picky');d.mealPrep=gv('ob-mealprep');{const cb=document.getElementById('ob-consent');d.consent=!!(cb&&cb.checked);}if(!d.consent){toast(t('obNeedConsent'));return;}
      const csv=v=>String(v||'').split(',').map(s=>s.trim()).filter(Boolean);
      try{
        const hh=await sj('/api/v1/me/household',{method:'PUT',body:JSON.stringify({household_size:Math.max(1,Math.min(20,Number(d.household)||3)),shared_dinner:true,cooking_minutes:Math.max(0,Math.min(240,Number(d.time)||30)),skill:['beginner','comfortable','advanced'].includes(d.skill)?d.skill:'comfortable',budget_minor:d.budget===''?(window.__ncPlan&&window.__ncPlan.household?window.__ncPlan.household.budget_minor:null):Math.max(0,Math.min(500000,Math.round(Number(d.budget)*100))),store:String(d.store||'other').slice(0,64),delivery_cadence:['weekly','three','daily'].includes(d.cadence)?d.cadence:'weekly'})});
        const it=await sj('/api/v1/me/intake',{method:'PUT',body:JSON.stringify({goals:d.goals,cultural_prefs:d.cultural,food_likes:csv(d.likes),food_dislikes:csv(d.dislikes),allergies:csv(d.allergies),household_notes:'',shared_meals:d.sharedMeals,picky_eaters:d.picky,meal_prep:d.mealPrep,consent_version:'v1-staging',completed:true})});
        if(hh.ok&&it.ok){window.__ncIntakeDraft=null;state.route='overview';state.obStep=1;await reloadPlan();const r2=await sj('/api/v1/me/intake');window.__ncIntake=(r2.j&&r2.j.data)||null;render();toast(t('obDone'));}
        else toast(pick('Could not save. Try again.','No se pudo guardar. Inténtalo de nuevo.'));
      }catch(e){toast(pick('Request failed.','La solicitud falló.'))}
      return;}
    if(action==='svc-choose'){try{const r=await sj('/api/v1/billing/checkout',{method:'POST',body:JSON.stringify({package_version_id:el.dataset.id})});if(r.ok&&r.j&&r.j.data){window.__ncPending={order_id:r.j.data.order_id,session_id:r.j.data.session_id};const oo=await sj('/api/v1/billing/orders');if(oo.ok&&Array.isArray(oo.j.data))window.__ncOrders=oo.j.data;render()}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')}catch(e){toast('Error')}return;}
    if(action==='svc-simpay'){try{const oid=el.dataset.id;const ord=(window.__ncOrders||[]).find(o=>o.id===oid);const sid=ord?(ord.stripe_checkout_session_id||(window.__ncPending&&window.__ncPending.session_id)):(window.__ncPending&&window.__ncPending.session_id);const r=await sj('/api/v1/webhooks/stripe',{method:'POST',body:JSON.stringify({id:'evt_client_'+Date.now(),type:'checkout.session.completed',data:{object:{id:sid,metadata:{order_id:oid}}}})});if(r.ok){window.__ncPending=null;await reloadPlan();toast(t('svcPaid'))}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')}catch(e){toast('Error')}return;}
    if(action==='srv-check'){try{const pid=window.__ncPlan.plan.id,day=Number(el.dataset.day),slot=el.dataset.slot;const done=srvDone(pid,day,slot);const r=done?await sj('/api/v1/me/completions',{method:'DELETE',body:JSON.stringify({plan_id:pid,day,slot})}):await sj('/api/v1/me/completions',{method:'POST',body:JSON.stringify({plan_id:pid,day,slot})});if(r.ok)await reloadPlan();else toast((r.j&&r.j.error&&r.j.error.message)||'Error')}catch(e){toast('Error')}return;}
    if(action==='srv-swap'){modal={type:'server-swap',day:Number(el.dataset.day),slot:el.dataset.slot};render();return;}
    if(action==='srv-swap-pick'){try{const r=await sj('/api/v1/me/plans/'+window.__ncPlan.plan.id+'/meals/swap',{method:'POST',body:JSON.stringify({day:modal.day,slot:modal.slot,recipe_revision_id:el.dataset.id})});if(r.ok&&r.j){modal=null;await reloadPlan();toast(t('planSwapped'))}else{const det=r.j&&r.j.data&&r.j.data.blocked_allergens;toast(det&&det.length?t('planSwapBlocked'):((r.j&&r.j.error&&r.j.error.message)||'Error'))}}catch(e){toast('Error')}return;}
    if(action==='srv-segment'){state.segment=Number(el.dataset.val);window.__ncGroceries=null;if(!window.__ncAccount)save();render();return;}
    if(action==='srv-groceries-retry'){window.__ncGroceries=null;render();return;}
    if(action==='srv-cadence'){state.cadence=el.dataset.val;state.segment=0;window.__ncGroceries=null;if(!window.__ncAccount)save();render();return;}
    if(action==='srv-pantry'){toggleServerPantry(el.dataset.id);return;}
    if(action==='srv-copy'){const G=window.__ncGroceries&&window.__ncGroceries.data;if(!G)return;const lines=[`Nutri Chapina · ${G.from_day}-${G.to_day}`,...(G.items||[]).filter(x=>Number(x.quantity)>0).map(x=>`${x.name} — ${x.quantity} ${x.unit}`)];const value=lines.join('\n');try{await navigator.clipboard.writeText(value);}catch(_){const a=document.createElement('textarea');a.value=value;document.body.append(a);a.select();document.execCommand('copy');a.remove();}toast(t('copySuccess'));return;}
    if(action==='srv-shop'){
      const G=window.__ncGroceries&&window.__ncGroceries.data;const gk=window.__ncGroceries&&window.__ncGroceries.key;
      if(!G||!gk)return;
      const adj=(window.__ncShopAdj&&window.__ncShopAdj[gk])||{};
      const skipm=(window.__ncShopSkip&&window.__ncShopSkip[gk])||{};
      document.querySelectorAll('input[data-shopqty]').forEach(n=>{const id=n.getAttribute('data-shopqty');const v=Number(n.value);if(id&&Number.isFinite(v)&&v>=0&&v<=100000)adj[id]=v;});
      window.__ncShopAdj[gk]=adj;window.__ncShop={key:gk,loading:true};render();
      try{
        const adjustments=Object.entries(adj).filter(([id,q])=>{const row=(G.items||[]).find(y=>y.ingredient_id===id);return row&&Number(q)!==Number(row.quantity);}).map(([ingredient_id,quantity])=>({ingredient_id,quantity:Number(quantity)}));
        const exclude=Object.keys(skipm).filter(id=>skipm[id]);
        const r=await sj('/api/v1/me/groceries/handoff',{method:'POST',body:JSON.stringify({from_day:G.from_day,to_day:G.to_day,provider:'walmart',adjustments,exclude})});
        if(r.ok&&r.j&&r.j.data&&r.j.data.url){window.__ncShop={key:gk,url:r.j.data.url,excluded:r.j.data.excluded||[]};}
        else if(r.st===403){window.__ncShop={key:gk,error:t('shopUnavailable')};}
        else{window.__ncShop={key:gk,error:((r.j&&r.j.error&&r.j.error.message)||'Error')};}
      }catch(e){window.__ncShop={key:gk,error:'Error'};}
      render();return;
    }
    if(action==='srv-refl'){try{const m=document.getElementById('srv-mood');const b=document.getElementById('srv-refl');const r=await sj('/api/v1/me/reflections',{method:'POST',body:JSON.stringify({week_start:mondayOfWeek(new Date()),mood:m?m.value:'good',body:b?b.value:''})});if(r.ok){await reloadPlan();toast(t('progSaved'))}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')}catch(e){toast('Error')}return;}
    if(action==='msg-open'){msgOpen(el.dataset.id);return;}
    if(action==='msg-back'){const M=msgState();M.open=null;M.messages=[];await msgRefresh();return;}
    if(action==='con-summary'){try{const r=await sj('/api/v1/me/consultations/appointments/'+encodeURIComponent(el.dataset.id)+'/summary');if(r.ok&&r.j){window.__ncSummary=r.j.data;modal={type:'server-summary'};render();}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')}catch(e){toast('Error')}return;}
    if(action==='con-find'){const C=conState();const gv=id=>{const n=document.getElementById(id);return n?n.value:''};
      C.pid=gv('con-pid');C.kind=gv('con-kind');C.dur=C.kind==='intro'?15:Number(gv('con-dur')||30);C.from=gv('con-from');C.to=gv('con-to');
      const dur=C.kind==='intro'?15:C.dur;
      try{const r=await sj(`/api/v1/me/consultations/slots?provider_id=${encodeURIComponent(C.pid)}&from=${encodeURIComponent(C.from)}&to=${encodeURIComponent(C.to)}&duration_min=${dur}`);
        if(r.ok&&r.j&&r.j.data){C.slots=(r.j.data.slots||[]).map(s=>({start_utc:s.start_utc,dur}));C.slotsKey=C.pid+C.from+C.to+dur;render();}
        else{C.slots=[];render();toast((r.j&&r.j.error&&r.j.error.message)||'Error')}}catch(e){toast('Error')}return;}
    if(action==='con-book'){const C=conState();const dur=C.kind==='intro'?15:C.dur;
      try{const r=await sj('/api/v1/me/consultations/appointments',{method:'POST',body:JSON.stringify({provider_id:C.pid,start_utc:el.dataset.start,duration_min:dur,kind:C.kind,idempotency_key:(crypto.randomUUID?crypto.randomUUID():'con-'+Date.now()+'-'+Math.random().toString(16).slice(2))})});
        if(r.ok){C.slots=[];await conRefresh();toast(t('conBooked'))}else toast((r.j&&r.j.error&&r.j.error.message)||t('conNoCredits'))}catch(e){toast('Error')}return;}
    if(action==='con-cancel'){try{const r=await sj('/api/v1/me/consultations/appointments/'+encodeURIComponent(el.dataset.id)+'/cancel',{method:'POST',body:JSON.stringify({})});if(r.ok){await conRefresh();toast(t('conCancelled'))}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')}catch(e){toast('Error')}return;}
    if(action==='con-resched'){const C=conState();C.reschedId=el.dataset.id;const ap=C.appts.find(a=>a.id===C.reschedId);if(ap){const d=new Date(ap.start_utc);C.from=new Date(d.getTime()-3*86400000).toISOString().slice(0,10);C.to=new Date(d.getTime()+10*86400000).toISOString().slice(0,10);C.slots=[];}render();return;}
    if(action==='con-resched-cancel'){conState().reschedId='';render();return;}
    if(action==='con-resched-pick'){const C=conState();try{const r=await sj('/api/v1/me/consultations/appointments/'+encodeURIComponent(C.reschedId)+'/reschedule',{method:'POST',body:JSON.stringify({start_utc:el.dataset.start})});if(r.ok){C.reschedId='';C.slots=[];await conRefresh();toast(t('conMoved'))}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')}catch(e){toast('Error')}return;}
    if(action==='remove-request'){state.requests.splice(Number(el.dataset.index),1);save();render();toast(t('requestRemoved'));return;}
    if(action==='switch-tier'){state.mode=el.dataset.mode;save();render();return;}
    if(action==='mood'){state.mood[state.day]=el.dataset.mood;save();render();toast(pick('Reflection saved','Reflexión guardada'));return;}
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal){modal=null;render();}});
  document.addEventListener('click',e=>{if(e.target.id==='modal-overlay'){modal=null;render();}});
  document.addEventListener('change',e=>{if(e.target.id==='session-type'){document.getElementById('duration-wrap').hidden=e.target.value!=='paid';}if(e.target.matches('input[data-action="checked-grocery"]')){state.checked[e.target.dataset.id]=e.target.checked;save();}if(e.target.matches('input[data-action="srv-pantry"]')){toggleServerPantry(e.target.dataset.id);}if(e.target.matches('input[data-action="srv-shop-skip"]')){const gk=window.__ncGroceries&&window.__ncGroceries.key;if(!gk)return;if(!window.__ncShopAdj[gk])window.__ncShopAdj[gk]={};document.querySelectorAll('input[data-shopqty]').forEach(n=>{const v=Number(n.value);if(Number.isFinite(v)&&v>=0&&v<=100000)window.__ncShopAdj[gk][n.getAttribute('data-shopqty')]=v;});if(!window.__ncShopSkip[gk])window.__ncShopSkip[gk]={};window.__ncShopSkip[gk][e.target.dataset.id]=e.target.checked;window.__ncShop=null;render();}if(e.target.matches('input[data-shopqty]')){const gk=window.__ncGroceries&&window.__ncGroceries.key;if(!gk)return;const v=Number(e.target.value);if(!window.__ncShopAdj[gk])window.__ncShopAdj[gk]={};if(Number.isFinite(v)&&v>=0&&v<=100000)window.__ncShopAdj[gk][e.target.getAttribute('data-shopqty')]=v;window.__ncShop=null;render();}});
  document.addEventListener('input',e=>{try{const t=e.target;if(t&&t.id&&(OB_FIELDS[t.id]!==undefined||t.id==='ob-consent'))syncObInputs();}catch(_){}});
  document.addEventListener('change',e=>{try{const t=e.target;if(t&&t.id&&(OB_FIELDS[t.id]!==undefined||t.id==='ob-consent'))syncObInputs();}catch(_){}});
  document.addEventListener('submit',e=>{if(e.target.id==='login-form'){e.preventDefault();const d=new FormData(e.target);sj('/api/v1/auth/login',{method:'POST',body:JSON.stringify({email:String(d.get('email')||'').trim(),password:String(d.get('password')||'')})}).then(async r=>{if(r.ok){save();ncClearAll();state.route='overview';await probeAccount().then(()=>{loadAccountState();return refreshServerState();});toast(t('saved'));}else if(r.j&&r.j.error&&r.j.error.code==='unverified'){state.route='verify';render();toast(t('unverifiedGo'));}else toast((r.j&&r.j.error&&r.j.error.message)||t('authFail'))});return;}
  if(e.target.id==='register-form'){e.preventDefault();const d=new FormData(e.target);sj('/api/v1/auth/register',{method:'POST',body:JSON.stringify({email:String(d.get('email')||'').trim(),password:String(d.get('password')||''),locale:lang})}).then(r=>{if(r.ok){state.route='login';render();toast(t('verifyNotice'));}else toast((r.j&&r.j.error&&r.j.error.message)||t('regFail'))});return;}
  if(e.target.id==='verify-form'){e.preventDefault();const d=new FormData(e.target);sj('/api/v1/auth/verify-email',{method:'POST',body:JSON.stringify({token:String(d.get('token')||'').trim()})}).then(r=>{if(r.ok){state.route='login';render();toast(t('verifyDone'));}else toast((r.j&&r.j.error&&r.j.error.message)||t('verifyExpired'))});return;}
  if(e.target.id==='resend-form'){e.preventDefault();const d=new FormData(e.target);sj('/api/v1/auth/resend-verification',{method:'POST',body:JSON.stringify({email:String(d.get('email')||'').trim()})}).then(r=>{if(r.ok)toast(t('resentDone'));else toast((r.j&&r.j.error&&r.j.error.message)||'Error')});return;}
  if(e.target.id==='forgot-form'){e.preventDefault();const d=new FormData(e.target);sj('/api/v1/auth/request-reset',{method:'POST',body:JSON.stringify({email:String(d.get('email')||'').trim()})}).then(r=>{if(r.ok)toast(t('forgotDone'));else toast((r.j&&r.j.error&&r.j.error.message)||'Error')});return;}
  if(e.target.id==='reset-form'){e.preventDefault();const d=new FormData(e.target);sj('/api/v1/auth/reset-password',{method:'POST',body:JSON.stringify({token:String(d.get('token')||'').trim(),password:String(d.get('password')||'')})}).then(r=>{if(r.ok){state.route='login';render();toast(t('resetDone'));}else toast((r.j&&r.j.error&&r.j.error.message)||t('verifyExpired'))});return;}
  if(e.target.id==='request-form'){
    e.preventDefault();const form=e.target;const type=form.querySelector('#session-type').value;const duration=type==='intro'?15:Number(form.querySelector('#session-duration').value);const date=form.querySelector('#session-date').value;const windowName=form.querySelector('#session-window').value;
    if(!date){toast(t('missingDate'));return;}const choice=new Date(`${date}T12:00:00`);if(choice<new Date(new Date().toDateString())){toast(t('pastDate'));return;}
    if(type==='paid'&&(state.mode!=='guided'||duration/30>credits())){toast(t('needCredits'));return;}
    if(type==='intro'&&state.requests.some(r=>r.type==='intro')){toast(t('freeUsed'));return;}
    state.requests.push({type,duration,date,window:windowName});save();render();toast(t('bookingSaved'));return;
  }
  if(e.target.id==='srv-house-form'){e.preventDefault();const d=new FormData(e.target);const body={household_size:Math.max(1,Math.min(20,Number(d.get('household'))||3)),shared_dinner:true,cooking_minutes:[15,30,45,60].includes(Number(d.get('time')))?Number(d.get('time')):30,skill:String(d.get('skill')),budget_minor:((window.__ncPlan&&window.__ncPlan.household&&window.__ncPlan.household.budget_minor)!=null?window.__ncPlan.household.budget_minor:null),store:String(d.get('store')),delivery_cadence:String(d.get('cadence'))};sj('/api/v1/me/household',{method:'PUT',body:JSON.stringify(body)}).then(async r=>{if(r.ok){await reloadPlan();toast(t('saved'));}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')});return;}
  if(e.target.id==='srv-intake-form'){e.preventDefault();const d=new FormData(e.target);const csv=v=>String(v||'').split(',').map(s=>s.trim()).filter(Boolean);const g=(window.__ncIntake||{}).goals||[];sj('/api/v1/me/intake',{method:'PUT',body:JSON.stringify({goals:g,food_likes:csv(d.get('likes')),food_dislikes:csv(d.get('dislikes')),allergies:csv(d.get('allergies')),cultural_prefs:String(d.get('cultural')||''),household_notes:((window.__ncIntake||{}).household_notes||'')})}).then(async r=>{if(r.ok){const r2=await sj('/api/v1/me/intake');window.__ncIntake=(r2.j&&r2.j.data)||null;render();toast(t('saved'));}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')});return;}
  if(e.target.id==='msg-new-form'){e.preventDefault();if(e.target.dataset.busy)return;e.target.dataset.busy='1';const d=new FormData(e.target);const kind=String(d.get('kind')||'support');msgState().newKind=kind;sj('/api/v1/me/messages/threads',{method:'POST',body:JSON.stringify({kind:kind,topic:String(d.get('topic')||'').slice(0,120),body:String(d.get('body')||'').slice(0,2000)})}).then(async r=>{try{delete e.target.dataset.busy}catch(_){}if(r.ok){toast(t('msgThreadOpened'));await msgRefresh();const M=msgState();if(r.j&&r.j.data&&r.j.data.id)await msgOpen(r.j.data.id);}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')});return;}
  if(e.target.id==='msg-reply-form'){e.preventDefault();if(e.target.dataset.busy)return;e.target.dataset.busy='1';const d=new FormData(e.target);const M=msgState();if(!M.open)return;sj('/api/v1/me/messages/threads/'+encodeURIComponent(M.open.id)+'/messages',{method:'POST',body:JSON.stringify({body:String(d.get('body')||'').slice(0,2000)})}).then(async r=>{try{delete e.target.dataset.busy}catch(_){}if(r.ok){toast(t('msgSent'));await msgOpen(M.open.id);}else toast((r.j&&r.j.error&&r.j.error.message)||'Error')});return;}
  if(e.target.id==='preferences-form'){e.preventDefault();const d=new FormData(e.target);state.cookingTime=String(d.get('time'));state.complexity=String(d.get('skill'));state.household=Math.max(1,Math.min(12,Number(d.get('household'))||1));state.budget=Math.max(1,Math.min(5000,Number(d.get('budget'))||120));state.store=String(d.get('store'));state.cadence=String(d.get('cadence'));state.segment=0;state.checked={};save();render();toast(t('saved'));return;}
  });
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&modal){modal=null;render();}});
  document.addEventListener('click',e=>{if(e.target?.id==='modal-overlay'){modal=null;render();}});
  // M2 staging integration: assigned plan + server recipes + structured groceries.
  // No API -> pure demo, unchanged. Server data never mixes with demo state.
  // M4 customer journey (staging only; demo mode untouched). Server data is
  // fetched on demand into window.__nc* caches; demo localStorage never mixes.
  function ncClearAll(){window.__ncPlan=null;window.__ncGroceries=null;window.__ncShop=null;window.__ncShopAdj={};window.__ncShopSkip={};window.__ncCon=null;window.__ncMsg=null;window.__ncSummary=null;window.__ncEnts=[];window.__ncProgress={completions:[],reflections:[]};window.__ncAvailable=[];window.__ncPackages=[];window.__ncOrders=[];window.__ncPantry=[];window.__ncIntake=null;window.__ncIntakeDraft=null;window.__ncPending=null;window.__ncDay=1;window.__ncWeek=1;window.__ncReady=false;}ncClearAll();
  async function sj(path,opts){
    try{
      const r=await fetch(path,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opts||{}));
      const j=await r.json().catch(()=>null);
      return {ok:r.ok,st:r.status,j};
    }catch(e){return {ok:false,st:0,j:null}}
  }
  async function refreshServerState(){
    if(!window.__ncAccount)return;
    try{loadAccountState();}catch(_){}
    try{
      const me=await sj('/api/v1/me');
      if(me.ok&&me.j&&me.j.data){window.__ncEnts=me.j.data.entitlements||[];window.__ncHousehold=me.j.data.household||window.__ncHousehold||null;}
      const iq=await sj('/api/v1/me/intake');
      window.__ncIntake=(iq.ok&&iq.j&&iq.j.data)||null;
      const pq=await sj('/api/v1/me/progress');
      if(pq.ok&&pq.j&&pq.j.data)window.__ncProgress={completions:pq.j.data.completions||[],reflections:pq.j.data.reflections||[],active_plan_id:pq.j.data.active_plan_id||null};
      const aq=await sj('/api/v1/me/recipes');
      if(aq.ok&&Array.isArray(aq.j.data))window.__ncAvailable=aq.j.data;
      const pack=await sj('/api/v1/public/packages');
      if(pack.ok&&Array.isArray(pack.j.data))window.__ncPackages=pack.j.data;
      const oo=await sj('/api/v1/billing/orders');
      if(oo.ok&&Array.isArray(oo.j.data))window.__ncOrders=oo.j.data;
      const py=await sj('/api/v1/me/pantry');
      if(py.ok&&Array.isArray(py.j.data))window.__ncPantry=py.j.data;
      if(window.__ncIntake&&window.__ncIntake.completed_at){window.__ncIntakeDraft=null;}else{state.route='onboarding';if([1,2,3].indexOf(state.obStep)<0)state.obStep=resumeObStep();}
      window.__ncReady=true;render();conRefresh();msgRefresh();
    }catch(e){}
  }
  async function toggleServerPantry(id){
    if(!id)return;
    try{
      const cur=await sj('/api/v1/me/pantry');const have={};if(cur.ok&&Array.isArray(cur.j.data))cur.j.data.forEach(p=>{have[p.ingredient_id]={ingredient_id:p.ingredient_id,quantity:Number(p.quantity),unit:p.unit}});
      if(have[id])delete have[id];
      else{const row=((window.__ncGroceries&&window.__ncGroceries.data&&window.__ncGroceries.data.items)||[]).find(x=>x.ingredient_id===id);if(row)have[id]={ingredient_id:id,quantity:row.quantity,unit:row.unit};}
      const r=await sj('/api/v1/me/pantry',{method:'PUT',body:JSON.stringify({items:Object.values(have)})});
      if(r.ok){window.__ncGroceries=null;await reloadPlan();toast(t('saved'))}else{render();toast((r.j&&r.j.error&&r.j.error.message)||'Error');}
    }catch(e){render();toast('Error')}
  }
  async function reloadPlan(){
    try{
      const p=await sj('/api/v1/me/plans');
      if(p.ok&&Array.isArray(p.j.data)&&p.j.data.length){
        const det=await sj('/api/v1/me/plans/'+p.j.data[0].id);
        if(det.ok&&det.j&&det.j.data&&Array.isArray(det.j.data.meals)){
          const ids=[...new Set(det.j.data.meals.map(m=>m.recipe_revision_id))];
          const recs=(window.__ncPlan&&window.__ncPlan.recipes)||{};
          await Promise.all(ids.filter(id=>!recs[id]).map(async id=>{try{const rr=await sj('/api/v1/me/recipes/'+id);if(rr.ok&&rr.j&&rr.j.data)recs[id]=rr.j.data}catch(e){}}));
          const me=await sj('/api/v1/me');
          window.__ncGroceries=null;window.__ncDay=1;window.__ncPlan={plan:det.j.data.plan,meals:det.j.data.meals,recipes:recs,household:(me.j&&me.j.data&&me.j.data.household)||{household_size:1}};
        }
      }
      const pq=await sj('/api/v1/me/progress');
      if(pq.ok&&pq.j&&pq.j.data)window.__ncProgress={completions:pq.j.data.completions||[],reflections:pq.j.data.reflections||[],active_plan_id:pq.j.data.active_plan_id||null};
      const me2=await sj('/api/v1/me');
      if(me2.ok&&me2.j&&me2.j.data)window.__ncEnts=me2.j.data.entitlements||[];
      const oo=await sj('/api/v1/billing/orders');
      if(oo.ok&&Array.isArray(oo.j.data))window.__ncOrders=oo.j.data;
      const py=await sj('/api/v1/me/pantry');
      if(py.ok&&Array.isArray(py.j.data))window.__ncPantry=py.j.data;
      render();
    }catch(e){}
  }
  function srvDone(planId,day,slot){
    return (window.__ncProgress.completions||[]).some(c=>String(c.plan_id)===String(planId)&&Number(c.day)===Number(day)&&c.slot===slot);
  }
  function mondayOfWeek(d){const x=new Date(d);x.setHours(12,0,0,0);const dow=(x.getDay()+6)%7;x.setDate(x.getDate()-dow);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`}
  function money(minor,cur){const n=(Number(minor)||0)/100;return (cur==='USD'?'$':'')+n.toLocaleString(lang==='es'?'es-US':'en-US',{maximumFractionDigits:n%1?2:0})}
  function resumeObStep(){try{const it=window.__ncIntake||{};const s1=((it.goals||[]).length>0)||!!it.cultural_prefs;const s2=!!it.shared_meals;return s1?(s2?3:2):1;}catch(_){return 1}}
  // Onboarding drafts are sensitive health information (goals, allergies,
  // restrictions, household details). They are NEVER written to localStorage:
  // authenticated drafts persist through the intake endpoint (merged
  // server-side without completing), guests keep memory-only drafts.
  let obSaveTimer=null;
  function draftPayload(d){
    const csv=v=>String(v==null?'':v).split(',').map(s=>s.trim()).filter(Boolean);
    const num=(v,fb)=>{const n=Number(v);return Number.isFinite(n)?n:fb;};
    return {
      intake:{goals:Array.isArray(d.goals)?d.goals:[],cultural_prefs:String(d.cultural||'').slice(0,500),food_likes:csv(d.likes).slice(0,40),food_dislikes:csv(d.dislikes).slice(0,40),allergies:csv(d.allergies).slice(0,20),shared_meals:String(d.sharedMeals||'').slice(0,500),picky_eaters:String(d.picky||'').slice(0,500),meal_prep:String(d.mealPrep||'').slice(0,500)},
      household:{household_size:Math.max(1,Math.min(20,num(d.household,3))),shared_dinner:true,cooking_minutes:[15,30,45,60].includes(Number(d.time))?Number(d.time):30,skill:['beginner','comfortable','advanced'].includes(d.skill)?d.skill:'comfortable',store:String(d.store||'other').slice(0,64),delivery_cadence:['weekly','three','daily'].includes(d.cadence)?d.cadence:'weekly',budget_minor:String(d.budget||'')===''?(window.__ncPlan&&window.__ncPlan.household&&window.__ncPlan.household.budget_minor!=null?window.__ncPlan.household.budget_minor:null):Math.max(0,Math.min(500000,Math.round(Number(d.budget)*100)))}
    };
  }
  async function pushObDraft(draft){
    if(!window.__ncAccount||!window.__ncIntakeDraft)return;
    try{
      const p=draftPayload(draft||obDraft());
      const r1=await sj('/api/v1/me/intake',{method:'PUT',body:JSON.stringify(p.intake)});
      const r2=await sj('/api/v1/me/household',{method:'PUT',body:JSON.stringify(p.household)});
      if(r1.ok){try{const q=await sj('/api/v1/me/intake');if(q.ok&&q.j)window.__ncIntake=q.j.data||window.__ncIntake;}catch(_){}}
      if(r2.ok){try{const m=await sj('/api/v1/me');if(m.ok&&m.j)window.__ncHousehold=m.j.data.household||window.__ncHousehold;}catch(_){}}
      void r1;void r2;
    }catch(_){}
  }
  function persistObDraft(){try{if(!window.__ncAccount||!window.__ncIntakeDraft)return;clearTimeout(obSaveTimer);obSaveTimer=setTimeout(()=>{pushObDraft();},1200);}catch(_){}}
  // One-time migration: remove drafts stored by older builds from every
  // local key (per-account and guest). Draft values live server-side now.
  function purgeLegacyDrafts(){try{const kill=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.indexOf(STORE)===0)kill.push(k);}kill.forEach(k=>{try{const o=JSON.parse(localStorage.getItem(k)||'{}');if(o&&o.obDraftVals!==undefined){delete o.obDraftVals;localStorage.setItem(k,JSON.stringify(o));}}catch(_){}});}catch(_){}}
  function loadAccountState(){try{const s=readState(storeKey());purgeLegacyDrafts();if([1,2,3].indexOf(s.obStep)>=0)state.obStep=s.obStep;if(s.productInterest==='digital'||s.productInterest==='guided')state.productInterest=s.productInterest;const LOGGED_OUT=['login','register','verify','forgot','reset'];const CONTENT=['overview','myPlan','groceries','consultations','messages','services','progress','preferences'];if(LOGGED_OUT.indexOf(state.route)>=0)state.route=CONTENT.indexOf(s.route)>=0?s.route:'overview';}catch(_){}}
  const OB_FIELDS={'ob-cultural':'cultural','ob-household':'household','ob-time':'time','ob-skill':'skill','ob-store':'store','ob-cadence':'cadence','ob-budget':'budget','ob-shared':'sharedMeals','ob-likes':'likes','ob-dislikes':'dislikes','ob-allergies':'allergies','ob-picky':'picky','ob-mealprep':'mealPrep'};
  function syncObInputs(){try{if(state.route!=='onboarding')return;const d=obDraft();let touched=false;for(const id in OB_FIELDS){const el=document.getElementById(id);if(!el)continue;const v=el.type==='checkbox'?!!el.checked:el.value;if(d[OB_FIELDS[id]]!==v){d[OB_FIELDS[id]]=v;touched=true;}}const cb=document.getElementById('ob-consent');if(cb&&d.consent!==!!cb.checked){d.consent=!!cb.checked;touched=true;}if(touched)persistObDraft();}catch(_){}}
  function obDraft(){
    if(!window.__ncIntakeDraft){
      const h=window.__ncHousehold||(window.__ncPlan&&window.__ncPlan.household)||{};
      const it=window.__ncIntake||{};
      const arr=v=>Array.isArray(v)?v.join(', '):'';
      window.__ncIntakeDraft={goals:it.goals||[],cultural:it.cultural_prefs||'',likes:arr(it.food_likes),dislikes:arr(it.food_dislikes),allergies:arr(it.allergies),sharedMeals:it.shared_meals||'',picky:it.picky_eaters||'',mealPrep:it.meal_prep||'',consent:!!it.consent_version,household:String(h.household_size||''),time:String(h.cooking_minutes||''),skill:h.skill||'',store:h.store||'',cadence:h.delivery_cadence||'',budget:h.budget_minor!=null?String(Math.round(h.budget_minor/100)):''};
    }
    return window.__ncIntakeDraft;
  }
  function login(){
    return `<div class="page-head"><div><p class="eyebrow">Nutri Chapina</p><h1>${t('signIn')}</h1></div></div>
    <section class="card card-pad" style="max-width:520px"><form id="login-form"><div class="field"><label>Email</label><input name="email" type="email" required autocomplete="username"></div>
    <div class="field"><label>${t('password')}</label><input name="password" type="password" required autocomplete="current-password"></div>
    <button class="btn" type="submit">${t('signIn')}</button></form>
    <p style="margin-top:14px"><button class="inline-link" data-action="go-register">${t('noAccount')} →</button></p><p style="margin-top:8px"><button class="inline-link" data-action="go-forgot">${t('forgotCta')}</button> · <button class="inline-link" data-action="go-verify">${t('verifyCta')}</button></p></section>`;
  }
  function register(){
    const interest=state.productInterest==='digital'?pick('You selected the 28-day digital plan. After creating your account, choose it in My services — prices are set by the server, never by this link.','Elegiste el plan digital de 28 días. Después de crear tu cuenta, elígelo en Mis servicios — los precios los define el servidor, nunca este enlace.'):state.productInterest==='guided'?pick('You selected guided support. After creating your account, choose it in My services — prices are set by the server, never by this link.','Elegiste el acompañamiento guiado. Después de crear tu cuenta, elígelo en Mis servicios — los precios los define el servidor, nunca este enlace.'):'';
    return `<div class="page-head"><div><p class="eyebrow">Nutri Chapina</p><h1>${t('signUp')}</h1></div></div>
    ${interest?`<div class="notice mb">${icon('check')}<div>${interest}</div></div>`:''}
    <section class="card card-pad" style="max-width:520px"><form id="register-form"><div class="field"><label>Email</label><input name="email" type="email" required autocomplete="username"></div>
    <div class="field"><label>${t('password')}</label><input name="password" type="password" required minlength="10" maxlength="128" autocomplete="new-password"></div>
    <button class="btn" type="submit">${t('signUp')}</button></form>
    <p style="margin-top:14px"><button class="inline-link" data-action="go-login">${t('haveAccount')} →</button></p></section>`;
  }
  function verifyView(){
    const qp=(()=>{try{return new URLSearchParams(location.search).get('token')||''}catch(e){return ''}})();
    return '<div class="page-head"><div><p class="eyebrow">Nutri Chapina</p><h1>'+t('verifyTitle')+'</h1><p class="sub">'+t('verifyNotice')+'</p></div></div>'
    +'<section class="card card-pad" style="max-width:520px"><form id="verify-form"><div class="field"><label>'+t('verifyToken')+'</label><input name="token" required minlength="10" value="'+esc(qp)+'"></div>'
    +'<button class="btn" type="submit">'+t('verifyCta')+'</button></form>'
    +'<div class="muted-divider"></div><p class="tiny muted">'+t('verifyExpired')+'</p>'
    +'<form id="resend-form"><div class="field"><label>Email</label><input name="email" type="email" required></div><button class="btn btn-light" type="submit">'+t('resendCta')+'</button></form>'
    +'<p style="margin-top:14px"><button class="inline-link" data-action="go-login">'+t('haveAccount')+' →</button></p></section>';
  }
  function forgot(){
    return '<div class="page-head"><div><p class="eyebrow">Nutri Chapina</p><h1>'+t('forgotTitle')+'</h1><p class="sub">'+t('forgotSub')+'</p></div></div>'
    +'<section class="card card-pad" style="max-width:520px"><form id="forgot-form"><div class="field"><label>Email</label><input name="email" type="email" required></div>'
    +'<button class="btn" type="submit">'+t('forgotCta')+'</button></form>'
    +'<p style="margin-top:14px"><button class="inline-link" data-action="go-login">'+t('haveAccount')+' →</button></p></section>';
  }
  function resetpw(){
    const qp=(()=>{try{return new URLSearchParams(location.search).get('token')||''}catch(e){return ''}})();
    return '<div class="page-head"><div><p class="eyebrow">Nutri Chapina</p><h1>'+t('resetTitle')+'</h1></div></div>'
    +'<section class="card card-pad" style="max-width:520px"><form id="reset-form"><div class="field"><label>'+t('verifyToken')+'</label><input name="token" required minlength="10" value="'+esc(qp)+'"></div>'
    +'<div class="field"><label>'+t('password')+'</label><input name="password" type="password" required minlength="10" maxlength="128" autocomplete="new-password"></div>'
    +'<button class="btn" type="submit">'+t('resetCta')+'</button></form>'
    +'<p style="margin-top:14px"><button class="inline-link" data-action="go-forgot">'+t('forgotCta')+' →</button></p></section>';
  }
  function onboarding(){
    const step=state.obStep||1;
    const d=obDraft();
    const dots=[1,2,3].map(n=>`<span class="daybtn ${step===n?'active':''}" style="cursor:default"><strong>${n}</strong></span>`).join('');
    const titles=[t('obStep1'),t('obStep2'),t('obStep3')];
    let body='';
    if(step===1){
      body=`<p class="tiny muted">${t('obGoals')} · ${t('obOptional')}</p><div class="pill-group">${[['energy',t('obGoalEnergy')],['weight',t('obGoalWeight')],['family',t('obGoalFamily')],['budget',t('obGoalBudget')]].map(([v,l])=>`<button class="pill ${d.goals.includes(v)?'selected':''}" data-action="ob-goal" data-val="${v}" aria-pressed="${d.goals.includes(v)}">${l}</button>`).join('')}</div>
      <div class="field" style="margin-top:16px"><label>${t('obCultural')}</label><input id="ob-cultural" value="${esc(d.cultural)}" maxlength="500"></div>
      <div class="modal-actions"><span></span><button class="btn" data-action="ob-next" data-step="1">${t('obNext')}</button></div>`;
    }else if(step===2){
      body=`<div class="field"><label>${t('householdSize')} · ${t('obRequired')}</label><input id="ob-household" type="number" min="1" max="12" value="${esc(d.household)}"></div>
      <div class="field"><label>${t('minutes')}</label><select id="ob-time">${options([['15',t('fifteen')],['30',t('thirty')],['45',t('fortyfive')],['60',t('sixty')]],d.time)}</select></div>
      <div class="field"><label>${t('complexity')}</label><select id="ob-skill">${options([['beginner',t('beginner')],['comfortable',t('comfortable')],['advanced',t('advanced')]],d.skill)}</select></div>
      <div class="field"><label>${t('prefStore')}</label><select id="ob-store">${options([['other',t('storeOther')],['walmart','Walmart'],['instacart','Instacart']],d.store)}</select></div>
      <div class="field"><label>${t('obBudget')} · ${t('obOptional')}</label><input id="ob-budget" type="number" min="1" max="5000" value="${esc(d.budget)}"></div><div class="field"><label>${t('obShared')} · ${t('obOptional')}</label><input id="ob-shared" value="${esc(d.sharedMeals)}" maxlength="500"></div><div class="field"><label>${t('cadence')}</label><select id="ob-cadence">${options([['weekly',t('onceWeek')],['three',t('everyThree')],['daily',t('daily')]],d.cadence)}</select></div>
      <div class="modal-actions"><button class="btn btn-light" data-action="ob-back">${t('obBack')}</button><button class="btn" data-action="ob-next" data-step="2">${t('obNext')}</button></div>`;
    }else{
      body=`<div class="field"><label>${t('obLikes')}</label><input id="ob-likes" value="${esc(d.likes)}"></div>
      <div class="field"><label>${t('obDislikes')}</label><input id="ob-dislikes" value="${esc(d.dislikes)}"></div>
      <div class="field"><label>${t('obAllergies')}</label><input id="ob-allergies" value="${esc(d.allergies)}"></div><div class="field"><label>${t('obPicky')} · ${t('obOptional')}</label><input id="ob-picky" value="${esc(d.picky)}" maxlength="500"></div><div class="field"><label>${t('obMealPrep')} · ${t('obOptional')}</label><input id="ob-mealprep" value="${esc(d.mealPrep)}" maxlength="500"></div><div class="field"><label style="display:flex;gap:8px;align-items:flex-start"><input id="ob-consent" type="checkbox" style="margin-top:4px"${d.consent?' checked':''}><span>${t('obConsent')}</span></label></div>
      <div class="modal-actions"><button class="btn btn-light" data-action="ob-back">${t('obBack')}</button><button class="btn" data-action="ob-finish">${t('obFinish')}</button></div>`;
    }
    return `<div class="page-head"><div><p class="eyebrow">${t('obTitle')}</p><h1>${titles[step-1]}</h1><p class="sub">${t('obSub')}</p></div></div>
    <div class="daystrip" role="group" aria-label="progress">${dots}</div>
    <section class="card card-pad" style="max-width:640px">${body}</section>`;
  }
  function pkgName(p){const l=(p.locale_data||{})[lang]||(p.locale_data||{}).en||{};return l.name||'Plan'}
  function serverServices(){
    if(!window.__ncReady){return loadingView();}
    const packs=window.__ncPackages||[];
    const paidByVersion={};(window.__ncOrders||[]).forEach(o=>{if(o.state==='paid'&&o.package_version_id)paidByVersion[o.package_version_id]=o;});
    const hasPlan=!!window.__ncPlan;
    const hasPaid=(window.__ncOrders||[]).some(o=>o.state==='paid');
    const expiredEnt=(window.__ncEnts||[]).some(e=>e.valid_to&&new Date(e.valid_to).getTime()<Date.now());
    const enrollBanner=(state.productInterest?`<div class="notice mb">${icon('spark')}<div>${state.productInterest==='digital'?pick('You came from the 28-day plan page — the matching service is highlighted below. Server prices apply.','Venías de la página del plan de 28 días — el servicio correspondiente está destacado abajo. Aplican los precios del servidor.'):pick('You came from the guided-support page — the matching service is highlighted below. Server prices apply.','Venías de la página de acompañamiento — el servicio correspondiente está destacado abajo. Aplican los precios del servidor.')}</div></div>`:'')
      +(hasPlan?`<div class="notice mb">${icon('check')}<div>${pick('Active enrollment: your dietitian-assigned plan is live in My plan.','Inscripción activa: tu plan asignado está disponible en Mi menú.')}</div></div>`
      :hasPaid?`<div class="notice mb">${icon('clock')}<div>${pick('Payment received — your plan is awaiting assignment by the dietitian.','Pago recibido — tu plan está pendiente de asignación por la nutricionista.')}</div></div>`
      :expiredEnt?`<div class="notice mb">${icon('alert')}<div>${pick('Your previous access has expired. Choose a service below to re-enroll.','Tu acceso anterior venció. Elige un servicio para reinscribirte.')}</div></div>`:'');
    const cards=packs.map(p=>{const owned=!!paidByVersion[p.id];const topup=p.duration_days==null;const state=hasPlan&&owned?'active':owned?'awaiting':expiredEnt?'re-enroll':'available';
      const pill=state==='active'?`<span class="pill">${t('svcCurrent')}</span>`:state==='awaiting'?`<span class="pill">${pick('Awaiting assignment','Pendiente de asignación')}</span>`:expiredEnt?`<span class="pill">${pick('Expired — re-enroll','Vencido — reinscríbete')}</span>`:`<button class="btn" data-action="svc-choose" data-id="${p.id}">${t('svcChoose')} ${icon('arrow')}</button>`;
      return `<section class="card service-card ${owned?'active':''}"><p class="eyebrow">${p.product_type==='recurring'?pick('SUBSCRIPTION','SUSCRIPCIÓN'):pick('ONE-TIME','PAGO ÚNICO')}</p><h2>${esc(pkgName(p))}</h2><p>${esc((((p.locale_data||{})[lang]||{}).description)||(((p.locale_data||{}).en||{}).description)||'')}</p><div class="service-points"><div>${icon('check')} ${p.duration_days||'—'} ${pick('days of access','días de acceso')}</div><div>${icon('check')} ${(p.credit_grant||0)} ${pick('consultation credits','créditos de consulta')}</div></div><div class="credit-num" style="margin:12px 0">${esc(money(p.price_minor,p.currency))}</div><p class="tiny muted">${pick('Staging simulation — no real charge.','Simulación de staging — sin cargo real.')}</p>${pill}</section>`}).join('');
    const pend=window.__ncPending?`<section class="card card-pad"><h2 class="section-title">${pick('Test purchase created','Compra de prueba creada')}</h2><p class="sub">${t('svcMockNote')}</p><button class="btn" data-action="svc-simpay" data-id="${window.__ncPending.order_id}">${t('svcSimPay')}</button></section>`:'';
    const enroll=(window.__ncOrders||[]).map(o=>`<div class="request-card"><strong>${esc(o.id.slice(0,8))}</strong> · ${esc(o.state)} · ${esc(money(o.total_minor,o.currency))}</div>`).join('');
    return `<div class="page-head"><div><p class="eyebrow">${t('servicesEyebrow')}</p><h1>${t('servicesTitle')}</h1><p class="sub">${t('servicesSub')}</p></div></div>
    ${enrollBanner}
    ${packs.length?`<div class="split" style="grid-template-columns:repeat(2,minmax(0,1fr))">${cards}</div>`:`<div class="empty">${t('svcNoPlans')}</div>`}${pend}
    <section class="card card-pad" style="margin-top:19px"><div class="card-head"><h2>${t('svcEnroll')}</h2></div>${enroll||`<div class="empty">${t('noRequests')}</div>`}<p class="tiny muted" style="margin-top:10px">${t('svcIntro')}</p></section>`;
  }
  window.__ncDay=1;
  function srvTitle(r){const c=(r.contents||[]).find(x=>x.locale===lang)||r.contents[0]||{};return c.title||''}
  function srvDayMeals(day){return (window.__ncPlan.meals||[]).filter(m=>m.day===day)}
  function srvDays(){const ds=[...new Set((window.__ncPlan.meals||[]).map(m=>m.day))].sort((a,b)=>a-b);return ds.length?ds:[1]}
  function loadingView(){
    return `<div class="page-head"><div><p class="eyebrow">Nutri Chapina</p><h1>${t('loading')}</h1></div></div><div class="empty">${t('loading')}</div>`;
  }
  function noPlanView(){
    return `<div class="page-head"><div><p class="eyebrow">${t('menuEyebrow')}</p><h1>${t('menuTitle')}</h1><p class="sub">${t('noPlanYet')}</p></div></div>
    <section class="card card-pad"><p>${t('noPlanBody')}</p><div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px"><button class="btn" data-route="services">${t('viewPlans')}</button><button class="btn btn-light" data-route="consultations">${icon('calendar')} ${t('requestSession')}</button></div></section>`;
  }
  function noPlanGroceries(){
    return `<div class="page-head"><div><p class="eyebrow">${t('groceryEyebrow')}</p><h1>${t('groceryTitle')}</h1><p class="sub">${t('noGrocYet')}</p></div></div>
    <section class="card card-pad"><p>${t('noPlanBody')}</p><div style="margin-top:14px"><button class="btn" data-route="services">${t('viewPlans')}</button></div></section>`;
  }
  function serverOverview(){
    const C=conState();
    if(!window.__ncReady||!C.loaded){conRefresh();return loadingView();}
    const weekStart=mondayOfWeek(new Date());
    const thisWeek=(window.__ncProgress.completions||[]).filter(c=>String(c.completed_at||'').slice(0,10)>=weekStart);
    const upcoming=(C.appts||[]).filter(a=>['requested','confirmed'].includes(a.status)&&new Date(a.start_utc).getTime()>Date.now()).sort((x,y)=>String(x.start_utc).localeCompare(String(y.start_utc)));
    const bal=C.credits&&C.credits.balance?C.credits.balance:{available:0,held:0,used:0};
    const intro=C.credits&&C.credits.intro?C.credits.intro:{eligible:false};
    return `<div class="page-head"><div><p class="eyebrow">${t('greeting')}</p><h1>${t('overview')}</h1></div></div>
    <div class="stats">${stat(t('program'),window.__ncPlan?t('ovActive'):t('ovNone'),t('program'),'leaf')}${stat(t('completedMeals'),String(thisWeek.length),t('thisWeek'),'check')}${stat(t('credits'),String(bal.available),t('creditsAvailable'),'calendar')}</div>
    <div class="split"><section class="card card-pad"><div class="card-head"><div><h2>${t('yourNextSteps')}</h2></div></div>
    ${window.__ncPlan?`<button class="inline-link" data-route="myPlan">${t('viewFullMenu')} ${icon('arrow')}</button>`:`<p>${t('noPlanBody')}</p><button class="btn" data-route="services" style="margin-top:10px">${t('viewPlans')}</button>`}
    <div class="muted-divider"></div>
    ${upcoming.length?`<p><strong>${t('conUpcoming')}:</strong> ${esc(fmtWhen(upcoming[0].start_utc))}</p><button class="inline-link" data-route="consultations">${t('requestSession')} ${icon('arrow')}</button>`:`<p>${intro.eligible?t('conIntroOk'):t('questionsBody')}</p><button class="inline-link" data-route="consultations">${t('requestSession')} ${icon('arrow')}</button>`}</section>
    <aside><div class="card card-pad"><div class="card-head"><h2>${t('consultationCredits')}</h2></div><div class="credit-num" style="margin:6px 0">${bal.available} <span class="muted small">${t('conAvail')}</span></div><p class="small muted">${bal.held} ${t('conHeld')} · ${bal.used} ${t('conUsed')}</p></div></aside></div>`;
  }
  function serverMenu(){
    const days=srvDays();
    const weeks=[];for(let s=1;s<=Math.max(...days);s+=7)weeks.push(days.filter(d=>d>=s&&d<s+7));
    if(!window.__ncWeek||!weeks[window.__ncWeek-1]||!weeks[window.__ncWeek-1].length)window.__ncWeek=1;
    const wdays=weeks[window.__ncWeek-1].length?weeks[window.__ncWeek-1]:days;
    if(wdays.indexOf(window.__ncDay)<0)window.__ncDay=wdays[0];
    const meals=srvDayMeals(window.__ncDay);
    const cards=meals.map(m=>{
      const r=window.__ncPlan.recipes[m.recipe_revision_id];
      const title=r?srvTitle(r):m.recipe_revision_id.slice(0,8);
      const serv=m.slot==='dinner'?(window.__ncPlan.household.household_size||1):1;
      return `<div class="card menu-card"><div class="menu-details"><div class="slot-label">${t(m.slot)} · ${pick('Day','Día')} ${m.day}</div><button class="recipe-title-button" data-action="view-server-recipe" data-id="${m.recipe_revision_id}"><strong>${esc(title)}</strong></button><span class="muted">${serv} ${pick('serving(s)','porción(es)')}${r&&r.nutrition_verified?' · '+t('nutVerified'):''}</span></div><div class="menu-actions"><button class="recipe-open-link" data-action="view-server-recipe" data-id="${m.recipe_revision_id}">${t('openIngredients')} ${icon('arrow')}</button><button class="check-chip ${srvDone(window.__ncPlan.plan.id,m.day,m.slot)?'done':''}" data-action="srv-check" data-day="${m.day}" data-slot="${m.slot}">${srvDone(window.__ncPlan.plan.id,m.day,m.slot)?icon('check'):icon('plus')} ${srvDone(window.__ncPlan.plan.id,m.day,m.slot)?t('planDone'):t('planCheck')}</button><button class="inline-link" data-action="srv-swap" data-day="${m.day}" data-slot="${m.slot}">${t('planSwap')} ${icon('refresh')}</button></div></div>`;
    }).join('');
    return `<div class="page-head"><div><p class="eyebrow">${t('menuEyebrow')}</p><h1>${t('menuTitle')}</h1><p class="sub">${t('menuSub')}</p><p class="muted small">${pick('Assigned plan from your dietitian. Swaps and check-ins arrive with guided support.','Plan asignado por tu nutricionista. Los cambios y registros llegan con el acompañamiento.')}</p></div><button class="btn btn-light" data-route="groceries">${icon('basket')} ${t('reviewList')}</button></div>
    <div class="pill-group" role="group" aria-label="${t('conWeeks')}">${weeks.map((w,i)=>`<button class="pill ${window.__ncWeek===i+1?'selected':''} " data-action="srv-week" data-week="${i+1}" aria-pressed="${window.__ncWeek===i+1}">${pick('Week ','Semana ')}${i+1}</button>`).join('')}</div>
    <div class="daystrip" role="group" aria-label="${t('thisWeek')}">${wdays.map(d=>`<button class="daybtn ${window.__ncDay===d?'active':''}" data-action="srv-day" data-day="${d}" aria-pressed="${window.__ncDay===d}"><span>${pick('Day','Día')}</span><strong>${d}</strong></button>`).join('')}</div>
    <div class="split"><section class="menu-cards">${cards||`<div class="empty">${t('noItems')}</div>`}</section></div>`;
  }
  function serverRecipeModal(revId){
    const r=(window.__ncPlan&&window.__ncPlan.recipes[revId])||null;
    if(!r)return `<div class="modal-shade" id="modal-overlay"><div class="modal" role="dialog" aria-modal="true"><p>${t('notConnected')}</p><div class="modal-buttons"><button class="btn btn-light" data-action="close-modal">${t('close')}</button></div></div></div>`;
    const title=srvTitle(r);
    const items=(r.items||[]).map(x=>`<li><span>${esc(x.name||'?')}</span><strong>${esc(String(x.quantity))} ${esc(x.unit||'')}</strong></li>`).join('');
    const steps=((r.contents.find(c=>c.locale===lang)||r.contents[0]||{}).steps||[]).map(s=>`<li>${esc(s)}</li>`).join('');
    const nut=r.nutrition_verified&&r.nutrition?`<h3>${t('nutTitle')}</h3><div class="nutrition-grid"><div class="nutrition-cell"><strong>${esc(String(r.nutrition.calories??''))} kcal</strong><span>${t('nutCal')}</span></div><div class="nutrition-cell"><strong>${esc(String(r.nutrition.protein_g??r.nutrition.protein??''))} g</strong><span>${t('nutPro')}</span></div><div class="nutrition-cell"><strong>${esc(String(r.nutrition.carbs_g??r.nutrition.carbs??''))} g</strong><span>${t('nutCarb')}</span></div><div class="nutrition-cell"><strong>${esc(String(r.nutrition.fiber_g??r.nutrition.fiber??''))} g</strong><span>${t('nutFib')}</span></div></div>`:`<p class="muted small">${t('nutUnverified')}</p>`;
    const img=(r.images&&r.images[0])?`<img src="${esc(r.images[0].path)}" alt="${esc(r.images[0].alt||'')}" style="width:100%;border-radius:10px;margin:0 0 14px">`:'';
    return `<div class="modal-shade" id="modal-overlay"><div class="modal recipe-modal" role="dialog" aria-modal="true" aria-labelledby="recipe-heading"><button aria-label="${pick('Close dialog','Cerrar ventana')}" class="modal-close" data-action="close-modal">×</button><span class="eyebrow">${t('recipeDetails')}</span><h2 id="recipe-heading">${esc(title)}</h2><p class="muted">${r.servings} ${t('recipeServing')}</p>${img}<div class="recipe-body"><h3>${t('recipeIngredients')}</h3><ul class="recipe-ingredients">${items||`<li>${t('noItems')}</li>`}</ul>${nut}<h3>${t('recipeDirections')}</h3><ol class="recipe-steps">${steps||`<li>${t('noItems')}</li>`}</ol><div class="recipe-disclaimer"><span>${t('recipeTip')}</span></div></div></div></div>`;
  }
  function srvPeriods(){
    const days=srvDays();const max=Math.max(...days);
    const cad=((window.__ncPlan&&window.__ncPlan.household&&window.__ncPlan.household.delivery_cadence)||state.cadence||'weekly');
    if(cad==='weekly'){const out=[];let w=1;for(let s=1;s<=max;s+=7){const e=Math.min(s+6,max);out.push({label:pick('Week ','Semana ')+w+pick(' · Days ',' · Días ')+s+'–'+e,from:s,to:e});w++}return out}
    if(cad==='three'){const out=[];for(let s=1;s<=max;s+=3)out.push({label:`${pick('Day','Día')} ${s}–${Math.min(s+2,max)}`,from:s,to:Math.min(s+2,max)});return out}
    return days.map(d=>({label:`${pick('Day','Día')} ${d}`,from:d,to:d}));
  }
  function serverGroceries(){
    const segs=srvPeriods();state.segment=Math.min(Math.max(0,state.segment),segs.length-1);
    const seg=segs[state.segment];const key=seg.from+'-'+seg.to;
    const G=window.__ncGroceries;
    if(!G||G.key!==key){window.__ncGroceries={key,loading:true,data:null,error:null};sj(`/api/v1/me/groceries?from_day=${seg.from}&to_day=${seg.to}`).then(function(r){if(!(window.__ncGroceries&&window.__ncGroceries.key===key))return;if(r.ok&&r.j&&r.j.data){window.__ncGroceries={key,data:r.j.data};}else{window.__ncGroceries={key,data:null,error:((r.j&&r.j.error&&r.j.error.message)||'load-failed')};}render();},function(){if(window.__ncGroceries&&window.__ncGroceries.key===key){window.__ncGroceries={key,data:null,error:'load-failed'};render();}});}
    const data=(window.__ncGroceries&&window.__ncGroceries.data)||null;
    if(!window.__ncShopAdj)window.__ncShopAdj={};
    if(!window.__ncShopSkip)window.__ncShopSkip={};
    const adj=(window.__ncShopAdj&&window.__ncShopAdj[key])||{};
    const skipm=(window.__ncShopSkip&&window.__ncShopSkip[key])||{};
    const rows=data?data.items.map(x=>{
      const q=(adj[x.ingredient_id]!==undefined&&adj[x.ingredient_id]!==null)?adj[x.ingredient_id]:x.quantity;
      const sk=!!skipm[x.ingredient_id];
      return `<div class="shopping-row"><label><input type="checkbox" data-action="srv-pantry" data-id="${x.ingredient_id}" ${x.pantry_applied?'checked':''}><span>${esc(x.name)}${x.unconverted?` <small class="muted">(${pick('no conversion','sin conversión')})</small>`:''}</span></label><span class="qty"><label class="tiny muted">${t('shopAdjust')} <input type="number" min="0" max="100000" step="any" value="${esc(String(q))}" data-shopqty="${x.ingredient_id}" aria-label="${esc(x.name)}" style="width:76px"></label> ${esc(x.unit)}${sk?` · ${t('shopSkip')}`:''}</span><span style="display:flex;gap:8px;align-items:center"><label class="tiny muted"><input type="checkbox" data-action="srv-shop-skip" data-id="${x.ingredient_id}" ${sk?'checked':''}> ${t('shopSkip')}</label><button class="pantry-btn" data-action="srv-pantry" data-id="${x.ingredient_id}">${x.pantry_applied?t('restore'):t('removeFromList')}</button></span></div>`;
    }).join(''):'';
    const shop=(window.__ncShop&&window.__ncShop.key===key)?window.__ncShop:null;
    const shopBlock=(()=>{
      if(!data)return '';
      if(shop&&shop.loading)return `<div class="card card-pad" style="margin-top:19px"><p>${t('shopPreparing')}</p></div>`;
      if(shop&&shop.url){
        const excl=(shop.excluded||[]).map(e=>{const row=(data.items||[]).find(y=>y.ingredient_id===e.ingredientId);return `<li>${esc(row?row.name:e.ingredientId)} — ${t('shopUnmapped')}</li>`;}).join('');
        return `<div class="card card-pad" style="margin-top:19px"><div class="card-head"><div><h2>${t('shopTitle')}</h2><p>${t('shopReview')}</p></div></div><a class="btn" href="${esc(shop.url)}" target="_blank" rel="noopener">${t('shopOpen')} ↗</a> <button class="btn btn-light" data-action="srv-shop">${t('shopAgain')}</button>${excl?`<ul class="tiny muted" style="margin-top:10px">${excl}</ul>`:''}<p class="tiny muted">${t('groceryNote')}</p></div>`;
      }
      if(shop&&shop.error)return `<div class="card card-pad" style="margin-top:19px"><div class="card-head"><div><h2>${t('shopTitle')}</h2><p>${t('shopReview')}</p></div></div><button class="btn" data-action="srv-shop">${icon('basket')} ${t('shopTitle')}</button><p class="tiny muted" style="margin-top:10px">${esc(shop.error)}</p></div>`;
      return `<div class="card card-pad" style="margin-top:19px"><div class="card-head"><div><h2>${t('shopTitle')}</h2><p>${t('shopReview')}</p></div></div><button class="btn" data-action="srv-shop">${icon('basket')} ${t('shopTitle')}</button></div>`;
    })();
    return `<div class="page-head"><div><p class="eyebrow">${t('groceryEyebrow')}</p><h1>${t('groceryTitle')}</h1><p class="sub">${t('grocerySub')}</p></div><button class="btn btn-light" data-action="srv-copy">${icon('basket')} ${t('copyList')}</button></div>
    <div class="card card-pad" style="margin-bottom:19px"><div class="card-head"><h2>${t('grocRange')}</h2></div><div class="pill-group">${[['weekly','onceWeek'],['three','everyThree'],['daily','daily']].map(([k,l])=>`<button class="pill ${state.cadence===k?'selected':''}" data-action="srv-cadence" data-val="${k}" aria-pressed="${state.cadence===k}">${t(l)}</button>`).join('')}</div></div>
    <section class="card card-pad"><div class="card-head"><div><h2>${t('needToShop')}</h2><p>${seg.label} · ${pick('serves household of','para un hogar de')} ${data?data.household_size:'…'}</p></div></div><div class="pill-group" style="margin-bottom:20px">${segs.map((p,i)=>`<button class="pill ${state.segment===i?'selected':''}" data-action="srv-segment" data-val="${i}">${p.label}</button>`).join('')}</div>
    ${data?(rows||`<div class="empty">${t('grocEmpty')}</div>`):((window.__ncGroceries&&window.__ncGroceries.error)?`<div class="empty">${pick('Could not load this grocery list. Quantities are not shown rather than guessed.','No se pudo cargar esta lista. No se muestran cantidades para no adivinar.')}</div><button class="btn btn-light" data-action="srv-groceries-retry">${icon('refresh')} ${pick('Retry','Reintentar')}</button>`:`<div class="empty">${t('loading')}</div>`)}<p class="tiny muted">${t('groceryNote')}</p></section>${shopBlock}`;
  }
  // M5 consultations: server-backed booking. Demo (logged-out) view untouched.
  function conState(){
    if(!window.__ncCon){
      const f=new Date(Date.now()+86400000),tt=new Date(Date.now()+14*86400000);
      window.__ncCon={loaded:false,credits:null,appts:[],notes:[],providers:[],
        kind:'paid',dur:30,pid:'',from:f.toISOString().slice(0,10),to:tt.toISOString().slice(0,10),
        slots:[],slotsKey:'',reschedId:''};
    }
    return window.__ncCon;
  }
  async function conRefresh(){
    if(!window.__ncAccount)return;
    const C=conState();
    try{
      const [cr,ap,pr,no]=await Promise.all([
        sj('/api/v1/me/consultations/credits'),
        sj('/api/v1/me/consultations/appointments?scope=all'),
        sj('/api/v1/me/consultations/providers'),
        sj('/api/v1/me/consultations/notifications'),
      ]);
      if(cr.ok&&cr.j&&cr.j.data)C.credits=cr.j.data;
      if(ap.ok&&Array.isArray(ap.j.data))C.appts=ap.j.data;
      if(pr.ok&&Array.isArray(pr.j.data))C.providers=pr.j.data;
      if(no.ok&&Array.isArray(no.j.data))C.notes=no.j.data;
      if(!C.pid&&C.providers.length)C.pid=C.providers[0].id;
      C.loaded=true;render();
    }catch(e){}
  }
  function conStatus(s){return {requested:t('stRequested'),confirmed:t('stConfirmed'),completed:t('stCompleted'),canceled:t('stCanceled'),no_show:t('stNoShow')}[s]||s}
  function fmtWhen(iso){try{return new Date(iso).toLocaleString(lang==='es'?'es-US':'en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return iso}}
  function conCreditsNeeded(C){return C.kind==='intro'?0:Math.max(1,Math.ceil((Number(C.dur)||30)/30))}
  function serverConsult(){
    const C=conState();
    if(!C.loaded){conRefresh();return `<div class="page-head"><div><p class="eyebrow">${t('consultationEyebrow')}</p><h1>${t('consultTitle')}</h1></div></div><div class="empty">${t('loading')}</div>`;}
    const bal=C.credits&&C.credits.balance?C.credits.balance:{granted:0,held:0,used:0,available:0};
    const intro=C.credits&&C.credits.intro?C.credits.intro:{eligible:false};
    const need=conCreditsNeeded(C);
    const upcoming=C.appts.filter(a=>['requested','confirmed'].includes(a.status)&&new Date(a.start_utc).getTime()>Date.now());
    const past=C.appts.filter(a=>!upcoming.includes(a));
    const slotRows=C.slots.map(s=>`<div class="shopping-row"><span>${fmtWhen(s.start_utc)} · ${C.kind==='intro'?pick('15 min free','15 min gratis'):s.dur+' '+t('conMin')+' · '+need+' '+t('conNeed')}</span><button class="btn" data-action="${C.reschedId?'con-resched-pick':'con-book'}" data-start="${esc(s.start_utc)}" ${C.kind!=='intro'&&bal.available<need?'disabled':''}>${C.reschedId?t('conResched'):t('conReserve')}</button></div>`).join('');
    return `<div class="page-head"><div><p class="eyebrow">${t('consultationEyebrow')}</p><h1>${t('consultTitle')}</h1><p class="sub">${t('consultSub')}</p></div></div>
    <div class="credit-box" style="margin-bottom:19px"><p class="eyebrow">${t('conCredits')}</p><div class="credit-num">${bal.available}<span style="font:400 16px var(--sans);color:#60745c"> ${t('conAvail')} · ${bal.held} ${t('conHeld')} · ${bal.used} ${t('conUsed')}</span></div><p class="small muted">${intro.eligible?t('conIntroOk'):t('conIntroUsed')}${C.kind!=='intro'&&bal.available<need?'<br>'+t('conNoCredits')+' '+t('conTopup'):''}</p></div>
    ${C.reschedId?`<section class="card card-pad" style="margin-bottom:19px"><strong>${t('conPickNew')}</strong> ${fmtWhen((C.appts.find(a=>a.id===C.reschedId)||{}).start_utc||'')} <button class="inline-link" data-action="con-resched-cancel">${t('conPickCancel')}</button></section>`:''}
    <div class="split"><section class="card card-pad"><div class="card-head"><div><h2>${t('conBook')}</h2><p>${t('conLocal')}</p></div></div>
    <div class="field"><label>${t('conProv')}</label><select id="con-pid">${C.providers.map(p=>`<option value="${p.id}" ${p.id===C.pid?'selected':''}>${esc(p.display_name||p.id.slice(0,8))}</option>`).join('')||`<option value="">--</option>`}</select></div>
    <div class="field"><label>${t('conKind')}</label><select id="con-kind">${options([['paid',t('conPaid')],['intro',t('conIntroFree')]],C.kind)}</select></div>
    <div class="field" ${C.kind==='intro'?'hidden':''}><label>${t('conDur')}</label><select id="con-dur">${options([['30','30 '+t('conMin')+' · 1 '+t('conNeed')],['60','60 '+t('conMin')+' · 2 '+t('conNeed')],['90','90 '+t('conMin')+' · 3 '+t('conNeed')]],String(C.dur))}</select></div>
    <div class="fields-two"><div class="field"><label>${t('conFrom')}</label><input id="con-from" type="date" value="${esc(C.from)}"></div><div class="field"><label>${t('conTo')}</label><input id="con-to" type="date" value="${esc(C.to)}"></div></div>
    <button class="btn" data-action="con-find">${icon('calendar')} ${t('conFind')}</button>
    <div style="margin-top:16px"><h3 class="section-title">${t('conSlots')}</h3>${slotRows||`<div class="empty">${t('conNoSlots')}</div>`}</div></section>
    <aside><div class="card card-pad"><div class="card-head"><h2>${t('conUpcoming')}</h2></div>${upcoming.map(a=>`<div class="request-card"><strong>${fmtWhen(a.start_utc)}</strong> · ${a.kind==='intro'?t('conIntroFree'):Math.round((new Date(a.end_utc).getTime()-new Date(a.start_utc).getTime())/60000)+' '+t('conMin')}<br><span class="muted">${conStatus(a.status)}</span><br><button class="inline-link" data-action="con-resched" data-id="${a.id}">${t('conResched')}</button> <button class="inline-link" data-action="con-cancel" data-id="${a.id}">${t('conCancel')}</button></div>`).join('')||`<div class="empty">${t('conNone')}</div>`}</div>
    <div class="card card-pad" style="margin-top:19px"><div class="card-head"><h2>${t('conHistory')}</h2></div>${past.map(a=>`<div class="request-card"><strong>${fmtWhen(a.start_utc)}</strong> · ${conStatus(a.status)}${a.has_summary?` · <button class="inline-link" data-action="con-summary" data-id="${a.id}">${t('msgViewSummary')}</button>`:''}</div>`).join('')||`<div class="empty">${t('conNone')}</div>`}</div>
    <div class="card card-pad" style="margin-top:19px"><div class="card-head"><h2>${t('conNotes')}</h2></div>${C.notes.slice(0,5).map(n=>`<div class="request-card"><strong>${esc(n.subject)}</strong><br>${esc(n.body)}</div>`).join('')||`<div class="empty">${t('noRequests')}</div>`}</div></aside></div>`;
  }
  // M6 messaging: server-backed threads. Demo (logged-out) view untouched.
  function messagesDemo(){
    return `<div class="page-head"><div><p class="eyebrow">${t('consultationEyebrow')}</p><h1>${t('messages')}</h1><p class="sub">${t('msgSub')}</p></div></div>
    <div class="split"><section class="card card-pad"><div class="card-head"><h2>${t('msgSupport')}</h2></div><div class="request-card"><strong>${pick('Sample: password help','Ejemplo: ayuda con contraseña')}</strong><br><span class="muted">${t('notSent')}</span></div><p class="tiny muted" style="margin-top:10px">${t('msgQNote')}</p><span class="badge badge-neutral">${t('notConnected')}</span></section>
    <aside><div class="card card-pad"><div class="card-head"><h2>${t('questions')}</h2></div><p class="sub">${t('questionsBody')}</p><span class="badge badge-neutral">${t('notConnected')}</span></div></aside></div>`;
  }
  function msgState(){
    if(!window.__ncMsg)window.__ncMsg={loaded:false,threads:[],open:null,messages:[],newKind:'support'};
    return window.__ncMsg;
  }
  async function msgRefresh(){
    if(!window.__ncAccount)return;
    const M=msgState();
    try{
      const r=await sj('/api/v1/me/messages/threads');
      if(r.ok&&Array.isArray(r.j.data)){M.threads=r.j.data;M.loaded=true;render();}
    }catch(e){}
  }
  async function msgOpen(id){
    const M=msgState();
    try{
      const r=await sj('/api/v1/me/messages/threads/'+encodeURIComponent(id));
      if(r.ok&&r.j&&r.j.data){M.open=r.j.data.thread;M.messages=r.j.data.messages;render();}
      else toast((r.j&&r.j.error&&r.j.error.message)||'Error');
    }catch(e){toast('Error')}
  }
  function msgStatus(s){return {open:t('msgOpen'),answered:t('msgAnswered'),closed:t('msgClosed'),needs_consultation:t('msgNeedsCon')}[s]||s}
  function msgWhen(iso){try{return new Date(iso).toLocaleString(lang==='es'?'es-US':'en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}catch(e){return iso}}
  function serverMessages(){
    const M=msgState();
    if(!M.loaded){msgRefresh();return `<div class="page-head"><div><p class="eyebrow">${t('consultationEyebrow')}</p><h1>${t('messages')}</h1></div></div><div class="empty">${t('loading')}</div>`;}
    if(M.open){
      const mine=window.__ncAccount&&window.__ncAccount.id;
      const canReply=M.open.kind==='support'&&M.open.status!=='closed';
      const bubbles=M.messages.map(m=>`<div class="request-card"><strong>${m.sender_id===mine?pick('You','Tú')+ ' · ':''}${esc(msgWhen(m.created_at))}</strong><br>${esc(m.body)}</div>`).join('');
      return `<div class="page-head"><div><p class="eyebrow">${t('consultationEyebrow')}</p><h1>${esc(M.open.topic)}</h1><p class="sub">${M.open.kind==='support'?t('msgSupport'):t('msgQuestion')} · ${msgStatus(M.open.status)}</p></div><button class="btn btn-light" data-action="msg-back">${t('msgBack')}</button></div>
      <section class="card card-pad" style="max-width:720px">${bubbles||`<div class="empty">${t('msgNoThreads')}</div>`}
      ${M.open.kind==='question'?`<p class="tiny muted" style="margin-top:12px">${t('msgQNote')}</p>`:''}
      ${M.open.status==='needs_consultation'?`<button class="btn" data-route="consultations" style="margin-top:10px">${t('msgBookCta')} ${icon('arrow')}</button>`:''}
      ${canReply?`<form id="msg-reply-form" style="margin-top:12px"><div class="field"><label>${t('msgReply')}</label><input name="body" required maxlength="2000"></div><button class="btn" type="submit">${icon('chat')} ${t('msgSend')}</button></form>`:M.open.kind==='question'&&M.open.status!=='closed'?`<p class="tiny muted" style="margin-top:12px">${t('msgQBlocked')}</p><button class="btn" data-route="consultations" style="margin-top:10px">${t('msgBookCta')} ${icon('arrow')}</button>`:''}</section>`;
    }
    return `<div class="page-head"><div><p class="eyebrow">${t('consultationEyebrow')}</p><h1>${t('messages')}</h1><p class="sub">${t('msgSub')}</p></div></div>
    <div class="split"><section class="card card-pad"><div class="card-head"><div><h2>${t('msgNew')}</h2></div></div>
    <form id="msg-new-form"><div class="field"><label>${t('conKind')}</label><select name="kind">${options([['support',t('msgSupport')],['question',t('msgQuestion')]],M.newKind)}</select></div>
    <div class="field"><label>${t('msgTopic')}</label><input name="topic" required minlength="2" maxlength="120"></div>
    <div class="field"><label>${t('msgBody')}</label><input name="body" required maxlength="2000"></div>
    <p class="tiny muted">${t('msgQNote')}</p><button class="btn" type="submit">${icon('chat')} ${t('msgSend')}</button></form></section>
    <aside><div class="card card-pad"><div class="card-head"><h2>${t('messages')}</h2></div>
    ${M.threads.map(x=>`<div class="request-card"><strong>${esc(x.topic)}</strong><br><span class="muted">${x.kind==='support'?t('msgSupport'):t('msgQuestion')} · ${msgStatus(x.status)}${x.last_body?' · '+esc(String(x.last_body).slice(0,60)):''}</span><br><button class="inline-link" data-action="msg-open" data-id="${x.id}">${t('msgReply')} ${icon('arrow')}</button></div>`).join('')||`<div class="empty">${t('msgNoThreads')}</div>`}</div></aside></div>`;
  }
  function serverSummaryModal(){
    const S=window.__ncSummary;
    if(!S)return '';
    return `<div class="modal-shade" id="modal-overlay"><div class="modal" role="dialog" aria-modal="true" aria-label="${t('msgSummary')}"><div class="modal-head"><h2>${t('msgSummary')}</h2><button class="close" data-action="close-modal" aria-label="${t('close')}">×</button></div>
    <p style="margin:12px 0">${esc(S.summary||t('msgNoSummary'))}</p>
    <h3>${t('msgGoals')}</h3><ul class="recipe-ingredients">${(S.goals||[]).map(g=>`<li><span>${esc(g)}</span></li>`).join('')||`<li>${t('noItems')}</li>`}</ul></div></div>`;
  }
  function serverSwapModal(){
    const opts=(window.__ncAvailable||[]).map(r=>`<button class="swap-option" data-action="srv-swap-pick" data-id="${r.revision_id}"><span><strong>${esc(r.title)}</strong></span></button>`).join('');
    return `<div class="modal-shade" id="modal-overlay"><div class="modal" role="dialog" aria-modal="true" aria-label="${t('planSwapTitle')}"><div class="modal-head"><h2>${t('planSwapTitle')}</h2><button class="close" data-action="close-modal" aria-label="${t('close')}">×</button></div><p class="sub" style="margin:12px 0 21px">${t('modalSwapCopy')}</p>${opts||`<div class="empty">${t('noItems')}</div>`}</div></div>`;
  }
  function serverProgress(){
    const conS=conState();
    if(!window.__ncReady||!conS.loaded){conRefresh();return loadingView();}
    const _allC=window.__ncProgress.completions||[];
    const R=window.__ncProgress.reflections||[];
    const _pid=(window.__ncPlan&&window.__ncPlan.plan&&window.__ncPlan.plan.id)||window.__ncProgress.active_plan_id||null;
    const C=_pid?_allC.filter(c=>String(c.plan_id)===String(_pid)):[];
    const weekStart=mondayOfWeek(new Date());
    const thisWeek=C.filter(c=>String(c.completed_at||'').slice(0,10)>=weekStart);
    const schedTotal=(window.__ncPlan&&window.__ncPlan.meals)?window.__ncPlan.meals.length:0;
    const balS=(conS.credits&&conS.credits.balance)||{available:0,held:0,used:0};
    const pct=schedTotal?Math.round(C.length/schedTotal*100):0;
    const maxDay=C.reduce((m,c)=>Math.max(m,Number(c.day)||0),0);
    const curWeek=maxDay?Math.ceil(maxDay/7):1;
    const upcoming=(conS.appts||[]).filter(a=>['requested','confirmed'].includes(a.status)&&new Date(a.start_utc).getTime()>Date.now()).sort((x,y)=>String(x.start_utc).localeCompare(String(y.start_utc)));
    const past=R.map(r=>`<div class="request-card"><strong>${esc(r.week_start)} · ${esc(r.mood||'')}</strong><br>${esc(r.body||'')}</div>`).join('');
    return `<div class="page-head"><div><p class="eyebrow">${t('progressEyebrow')}</p><h1>${t('progressTitle')}</h1><p class="sub">${t('progressSub')}</p></div></div>
    <div class="stats">${stat(t('completedMeals'),String(thisWeek.length),t('thisWeek'),'check')}${stat(t('progTotal'),schedTotal?`${C.length} / ${schedTotal} · ${pct}%`:pick('No plan yet','Sin plan aún'),window.__ncPlan?`${pick('Week ','Semana ')}${curWeek}${maxDay?` · ${pick('Day ','Día ')}${maxDay}`:''}`:t('thisWeek'),'chart')}${stat(t('credits'),String(balS.available),`${t('creditsAvailable')} · ${balS.held} ${t('conHeld')} · ${balS.used} ${t('conUsed')}`,'calendar')}</div>
    ${upcoming.length?`<section class="card card-pad" style="margin-bottom:19px"><strong>${t('conUpcoming')}:</strong> ${esc(fmtWhen(upcoming[0].start_utc))} <button class="inline-link" data-route="consultations">${t('requestSession')} ${icon('arrow')}</button></section>`:''}
    <div class="split"><section class="card card-pad"><div class="card-head"><div><h2>${t('progReflect')}</h2><p>${t('progMood')} (${esc(weekStart)})</p></div></div>
    <div class="field"><label>${t('todayFeel')}</label><select id="srv-mood">${options([['great',t('feelGreat')],['good',t('feelGood')],['okay',t('feelOkay')],['tough',t('feelTough')],['reset',t('feelReset')]],'good')}</select></div>
    <div class="field"><label>${t('progressTitle')}</label><input id="srv-refl" maxlength="1000" placeholder="${t('noItems')}"></div>
    <button class="btn" data-action="srv-refl">${icon('check')} ${t('progSave')}</button></section>
    <aside><div class="card card-pad"><div class="card-head"><h2>${t('progPast')}</h2></div>${past||`<div class="empty">${t('noRequests')}</div>`}</div>
    <div class="card card-pad" style="margin-top:19px"><div class="card-head"><div><h2>${t('yourNextSteps')}</h2></div></div><button class="inline-link" data-route="myPlan">${t('viewFullMenu')} ${icon('arrow')}</button></div></aside></div>`;
  }
  function serverPreferences(){
    if(!window.__ncReady){return loadingView();}
    const h=(window.__ncPlan&&window.__ncPlan.household)||{};
    const it=window.__ncIntake||{};
    const arr=v=>Array.isArray(v)?v.join(', '):'';
    return `<div class="page-head"><div><p class="eyebrow">${t('prefsEyebrow')}</p><h1>${t('prefsTitle')}</h1><p class="sub">${t('prefSubServer')}</p></div></div><div class="split">
    <section class="card card-pad"><div class="card-head"><div><h2>${t('household')}</h2></div></div><form id="srv-house-form" class="profile-grid">
    <div class="field"><label>${t('householdSize')}</label><input name="household" type="number" min="1" max="12" value="${esc(String(h.household_size||''))}" required></div>
    <div class="field"><label>${t('minutes')}</label><select name="time">${options([['15',t('fifteen')],['30',t('thirty')],['45',t('fortyfive')],['60',t('sixty')]],String(h.cooking_minutes||30))}</select></div>
    <div class="field"><label>${t('complexity')}</label><select name="skill">${options([['beginner',t('beginner')],['comfortable',t('comfortable')],['advanced',t('advanced')]],h.skill||'comfortable')}</select></div>
    <div class="field"><label>${t('prefStore')}</label><select name="store">${options([['other',t('storeOther')],['walmart','Walmart'],['instacart','Instacart']],h.store||'other')}</select></div>
    <div class="field"><label>${t('cadence')}</label><select name="cadence">${options([['weekly',t('onceWeek')],['three',t('everyThree')],['daily',t('daily')]],h.delivery_cadence||'weekly')}</select></div>
    <div class="wide"><button class="btn" type="submit">${icon('check')} ${t('savePrefs')}</button></div></form></section>
    <aside><div class="card card-pad"><div class="card-head"><div><h2>${t('prefIntake')}</h2></div></div><form id="srv-intake-form">
    <div class="field"><label>${t('prefGoals')}</label><input name="goals" value="${esc(arr(it.goals))}" maxlength="600"></div>
    <div class="field"><label>${t('obLikes')}</label><input name="likes" value="${esc(arr(it.food_likes))}" maxlength="600"></div>
    <div class="field"><label>${t('obDislikes')}</label><input name="dislikes" value="${esc(arr(it.food_dislikes))}" maxlength="600"></div>
    <div class="field"><label>${t('obAllergies')}</label><input name="allergies" value="${esc(arr(it.allergies))}" maxlength="600"></div>
    <div class="field"><label>${t('obCultural')}</label><input name="cultural" value="${esc(it.cultural_prefs||'')}" maxlength="500"></div>
    <button class="btn" type="submit">${icon('check')} ${t('prefSaveIntake')}</button></form></div></aside></div>`;
  }
  // Auth-gated boot (Finding: no fictional content before auth resolves).
  // pending: session check in flight -> neutral loading shell, no demo data.
  // guest: server proved signed-out (401) -> honest demo mode.
  // failed: check itself unreachable -> explicit error + retry, never silent demo.
  window.__ncAccount=null;window.__ncPlan=null;window.__ncAuthState='pending';
  function authShell(kind){
    const inner=kind==='pending'
      ? `<p class="eyebrow">Nutri Chapina</p><h1>${t('authCheck')}</h1>`
      : `<p class="eyebrow">Nutri Chapina</p><h1>${t('authFailed')}</h1><p class="sub">${t('authFailedSub')}</p><div class="modal-actions" style="justify-content:center"><button class="btn" data-action="auth-retry">${t('authRetry')}</button></div>`;
    return `<div class="app"><main class="main"><div class="content"><section class="card card-pad" style="max-width:520px;margin:8vh auto;text-align:center" role="status" aria-live="polite">${inner}</section></div></main></div>`;
  }
  async function probeAccount(){
    window.__ncAuthState='pending';render();
    try{
      const r=await fetch('/api/v1/me',{credentials:'same-origin'});
      if(!r.ok){
        if(r.status===401&&window.__ncAccount){ncClearAll();window.__ncAccount=null;state.route='login';window.__ncAuthState='guest';render();toast(t('sessExpired'));}
        else{window.__ncAuthState='guest';render();}
        return;
      }
      const j=await r.json().catch(()=>null);
      if(!(j&&j.data&&j.data.user&&j.data.user.email)){window.__ncAuthState='guest';render();return;}
      window.__ncAccount={email:j.data.user.email,id:j.data.user.id};
      window.__ncAuthState='authed';
      try{
        const p=await (await fetch('/api/v1/me/plans',{credentials:'same-origin'})).json().catch(()=>null);
        if(p&&Array.isArray(p.data)&&p.data.length){
          const det=await (await fetch('/api/v1/me/plans/'+p.data[0].id,{credentials:'same-origin'})).json().catch(()=>null);
          if(det&&det.data&&Array.isArray(det.data.meals)){
            const ids=[...new Set(det.data.meals.map(m=>m.recipe_revision_id))];
            const recs={};
            await Promise.all(ids.map(async id=>{
              try{
                const rr=await (await fetch('/api/v1/me/recipes/'+id,{credentials:'same-origin'})).json().catch(()=>null);
                if(rr&&rr.data)recs[id]=rr.data;
              }catch(e){}
            }));
            window.__ncPlan={plan:det.data.plan,meals:det.data.meals,recipes:recs,household:(j.data.household||{household_size:1})};
          }
        }
      }catch(e){}
      render();
    }catch(e){if(!window.__ncAccount)window.__ncAuthState='failed';render();}
  }
  purgeLegacyDrafts();
  probeAccount().then(()=>refreshServerState());
  render();
})();
