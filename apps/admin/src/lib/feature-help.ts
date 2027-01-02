import type { TopicHelp } from '@/components/screen-info';

/** What, why, how and where for the cards about parents, teens and their surveys. Used as <CardHeader info={…} />. */
const help = (title: string, h: Required<TopicHelp>) => ({ title, help: h });

export const FEATURE_HELP = {
  sentPreview: help('What a member was sent', {
    what: 'Every mail this person got, from MADP or from the panel itself, and every Supply360 survey with its card.',
    why: 'You see what the member saw, and whether a survey really reached their Surveys page.',
    how: [
      'Pick a mail on the left. It opens as it was sent, with links, codes and addresses taken out.',
      'Open Supply360 surveys for the card, whether it reached the page, where it stands now, and its mails.',
      'For a teen, switch between the teen and the parent: most mails go to the parent.',
    ],
    where:
      'MADP’s mails come from its Queue and log. The panel’s own mails (confirm e-mail, password, consent) come from the panel, from its update on; their content stays 180 days. Every look is in the audit log.',
  }),
  studentList: help('The list of students', {
    what: 'Every active adult member of T2O, MFR and MHO whose employment status is Student, with their studies and the career they want.',
    why: 'You see who can answer a survey for students before Supply360 counts them.',
    how: [
      'Filter by level, study field, career field, country, panel and progress. Search and sort work on the whole list.',
      'Click a name for the member’s page. Preview shows the mails and surveys they got.',
      'In Supply360 pick the audience Students; the same answers are its filters.',
    ],
    where: 'From the members’ own answers, with every sync. Teens are in the Teen Panel, never here. Nobody is made a student by MADP.',
  }),
  studentSwitch: help('The switch for student questions', {
    what: 'Turns “Student” and the study and career questions on, one panel at a time.',
    why: 'You start when you are ready, and can go back at any time. No answer is ever deleted.',
    how: [
      'Press the switch, write why, and confirm.',
      'Members who choose Student get the questions inside their Education profile. Their other profiles open as for everybody, without work and personal income questions.',
    ],
    where: 'On the panel itself, for adults only. “Update needed” means the panel still runs an older build.',
  }),
  studentQuestions: help('The questions students get', {
    what: 'All study, study life, career and higher studies questions, in the order members see them.',
    why: 'You can leave out a question or say it in other words without a developer.',
    how: [
      'Use the small switch to leave a question out. What follows from it is left out too.',
      'Use the pencil for the wording. “Use it again” brings back the first wording.',
      'Tick the panels the change is for.',
    ],
    where: 'Lists follow the answers before them and the member’s country. Questions without a switch on a panel are not in its build yet.',
  }),
  studentTyped: help('Answers written under Other', {
    what: 'What students wrote when their school, degree, branch or another answer was not in the list.',
    why: 'The lists grow with real answers, and wrong or rude words never get in.',
    how: [
      'Add puts it in that one list, for example the universities of India. You can correct the spelling first.',
      'Merge gives these members an answer that is already there.',
      'Remove leaves it out. Those members keep Other.',
    ],
    where: 'Straight from the panels. Texts and numbers only, never who wrote them.',
  }),
  connectInvite: help('Invite parents to SampConnect', {
    what: 'A mail to parents of teens. Its page asks two separate things: may my teen use SampConnect, and do I want to join it myself.',
    why: 'Parents who gave their permission earlier were never asked about SampConnect, so their teens cannot open it.',
    how: [
      'Switch SampConnect on for teens first, under Access settings. Until then nobody can be asked.',
      'Tick parents in the list, or narrow it by panel, country and “Asked or not”.',
      'Press “Check who can be asked”. Nothing is sent yet: you see the number, who is left out and why, and the mail itself.',
      'Write a reason and press Send. If some are left, check and send once more.',
    ],
    where:
      'The parent’s own panel sends the mail from its own mail server. Each mail is in Communications → Queue and log, and the answers are in the table below.',
  }),
  connectAuto: help('Ask new parents by itself', {
    what: 'A switch per panel. When it is on, MADP sends the SampConnect question to new parents without you.',
    why: 'New parents see the question right after the panel’s consent form, but some leave it open. They get a friendly mail.',
    how: [
      'Switch a panel on. Its options open: countries, how long to wait, and the reminders.',
      'Only parents whose permission came after the switch are mailed. Invite the earlier ones by hand.',
      'Switch it off at any time. Nothing more goes out.',
    ],
    where:
      'MADP checks every hour. Sending control still decides: while e-mail is off there, nothing goes out.',
  }),
  connectWaiting: help('Parents to invite', {
    what: 'Every parent with an active permission for a teen who has not said yes or no to SampConnect.',
    why: 'You see at one look who was never asked and who still has to answer.',
    how: [
      'Filter by panel, country, and asked or not.',
      'Tick the parents you want. The box above counts them.',
      'A parent who answers leaves this list and shows under “What the parents said”.',
    ],
    where: 'The list comes from the three panels with each sync. Press Refresh now to read it at once.',
  }),
  connectAnswers: help('What the parents said', {
    what: 'The answer of each parent: waiting, yes or no for the teen, and whether the parent wants SampConnect too.',
    why: 'A teen gets SampConnect only after a yes. Here you can show who agreed and when.',
    how: [
      'Use the buttons to see only those who wait, said yes or said no.',
      'Nobody here can answer for a parent. The parent changes the answer with the link in the e-mail.',
    ],
    where: 'The panels keep the answers and MADP reads them with each sync.',
  }),
  parentInvite: help('Invite parents to say yes to surveys', {
    what: 'A mail that asks a parent whether they want surveys made for parents.',
    why: 'The permission for a teen is not a yes to surveys. Parents get surveys only after a yes of their own.',
    how: [
      'Tick parents in the list, or use its filters.',
      'Press “Check who can be asked” to see the number, who is left out and the mail.',
      'Write a reason and send. After a yes the parent can also open a free account.',
    ],
    where:
      'The answer shows in the list on this page. After a yes, Supply360 can find the parent under Parents.',
  }),
  parentAuto: help('Invite new parents by itself', {
    what: 'A switch per panel that sends the survey question to new parents without you.',
    why: 'Nobody has to remember to ask each new parent who left the question open on the consent form.',
    how: [
      'Switch a panel on. Its options open: countries, how long to wait, and the reminders.',
      'Only parents whose permission came after the switch are mailed.',
      'Switch it off at any time.',
    ],
    where: 'MADP checks every hour, and Sending control still decides whether any e-mail goes out.',
  }),
  parentList: help('Parents', {
    what: 'Each parent, the teen they belong to, and their own answer about surveys.',
    why: 'Parents are an audience of their own, kept apart from teens and from adult members.',
    how: [
      'Filter by panel, country and answer.',
      'Click a teen to open that teen.',
      'Tick parents to invite them with the box above.',
    ],
    where: 'The panels collect it with the teen’s consent form. MADP reads it with each sync.',
  }),
  teenSurveys: help('Surveys for teens', {
    what: 'Every survey that Supply360 wants to send to teens. Each one waits here for a person.',
    why: 'Members under 18 are protected: no survey reaches a teen until an admin has read and approved it.',
    how: [
      'Read the survey in Supply360.',
      'Approve it, or reject it with a reason.',
      'After a yes it shows on the teen’s dashboard, and the parent gets a mail about it.',
    ],
    where: 'Supply360 sends the request and MADP holds it for up to 14 days.',
  }),
  supply360Surveys: help('Supply360 surveys', {
    what: 'The surveys sent from Supply360 to your members, parents and teens.',
    why: 'You follow invitations, reminders and results without leaving MADP.',
    how: [
      'Newest first. Search, sort or filter the table.',
      'Change or stop a survey in Supply360, not here.',
    ],
    where: 'Supply360 runs the surveys. MADP keeps who was invited and what came back.',
  }),
  allSurveys: help('Panel surveys of every panel', {
    what: 'The panels’ own surveys of T2O, MFR and MHO in one table.',
    why: 'One look over all three, without switching the brand each time.',
    how: [
      'Search, sort or filter the table.',
      'Open a survey to work on it. The brand at the top then switches to its panel.',
    ],
    where: 'Read live from each panel. A panel that does not answer is named above the table.',
  }),
  adultTerms: help('Move to adult terms', {
    what: 'Where each teen is in the move from a teen account to an adult one.',
    why: 'At 18 the parent’s permission ends and the member has to agree to the terms in their own name.',
    how: ['Look for the steps with many teens waiting.', 'Open a teen from the list to see their own step.'],
    where: 'Worked out from the birth date and the consents each panel sent.',
  }),
} as const;
