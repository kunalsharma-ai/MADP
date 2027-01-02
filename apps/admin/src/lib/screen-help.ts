/**
 * The "i" help of every console screen: why it exists, where its data comes from and where it acts, and how to use
 * it. Keyed by the screen's menu path; a detail page (e.g. /members/123) uses its parent's entry. A test checks that
 * every menu entry has one (screen-help.test.ts).
 */
export interface ScreenHelp {
  why: string;
  where: string;
  how: string[];
}

export const SCREEN_HELP: Record<string, ScreenHelp> = {
  '/': {
    why: 'One view of the whole audience: how many unique people MADP holds and how they spread over panels and segments.',
    where:
      'MADP’s own database, filled by each panel’s sync. People are counted once across all panels; DEMO data is never mixed into live counts.',
    how: [
      'Read the unique-people total first; panel and segment memberships are shown beside it, not added to it.',
      'Who is on your panels shows parents, teens, consumers, professionals, patients and the rest, each with its own number. Click one to open it.',
      'Use the brand switcher at the top to look at one panel.',
      'Open Audience explorer or Geography to dig into a number.',
    ],
  },
  '/insights': {
    why: 'Points you to things worth acting on (a drop in sign-ups, stale profiles) using fixed, documented rules.',
    where: 'Computed from MADP’s own counts, panel by panel. Nothing is changed automatically.',
    how: [
      'Open an insight to see the rule and numbers behind it.',
      'Accept or dismiss it with a reason; the decision is audited.',
    ],
  },
  '/downloads': {
    why: 'No file leaves MADP on one person’s word. A second admin approves every download first.',
    where:
      'Every Download button in the console sends its file here. MADP keeps it encrypted until it is downloaded, rejected or closed, then erases it.',
    how: [
      'Press Download on any screen and say why you need the file.',
      'A different admin who may approve downloads (Super Admin, or a role with export.approve) approves or rejects it here. Nobody can approve their own.',
      'After approval, download the file once, within 24 hours. A request nobody decides closes after 7 days.',
    ],
  },
  '/reports': {
    why: 'Download the standard reports for meetings, clients or checks.',
    where:
      'MADP’s database. One table per panel, never summed across panels. A second admin approves each download, and it is recorded in the security audit.',
    how: [
      'Pick a report and the panels.',
      'Choose a format and say why you need it; the file is on Download approvals once approved. Every row carries its data mode (DEMO or live).',
    ],
  },
  '/audience': {
    why: 'Answer “how many people do we have who…” across panels, segments, countries and profile answers.',
    where:
      'MADP’s unique-person counts. Small cells are hidden; health answers need the health permission and a stated purpose.',
    how: [
      'Tick panels, segments and countries, and add answer filters if needed.',
      'Read the unique-people total; memberships per panel and segment are shown beside it.',
      'Save the filter as an audience on Segments & audiences if you will reuse it.',
    ],
  },
  '/audience/duplicates': {
    why: 'Find members who joined the same panel more than once, and merge them into one account.',
    where:
      'Each panel’s own member list, read live for every panel you may open. E-mail and phone stay masked; Show and Copy ask for a reason. The panel does the merge and keeps what it needs to undo it.',
    how: [
      'Pick a rule (same e-mail, same phone…) and a panel, or look at all panels together.',
      'In a group choose which account to keep and which to close, then press Dry run to see what moves.',
      'Give a reason and merge. The member gets one e-mail, sent through Sending control.',
      'Pick one panel to merge every group at once, or to undo a merge from the Merges list.',
    ],
  },
  '/audience-segments': {
    why: 'Decide which segments MADP has (Consumers, Professionals, Patients, Caregivers, Teens and your own) and how each panel’s member category joins them.',
    where:
      'MADP’s segment list and rules. Sync applies the rules to new and updated members; counts, filters, Supply360 and campaigns use the segments.',
    how: [
      'Add a segment, then add a rule linking a panel’s category value (for example “b2c”) to it.',
      'Rename or reorder with Edit. Archive to hide a segment and stop new members joining; Restore brings it back.',
      'The Parents card opens the Parents list. Parents are not members, so they have no rule and are not in the segment numbers.',
      'Delete works only while a segment has no members. Built-in segments can’t be deleted, and Teens always stays a minors segment.',
    ],
  },
  '/geo': {
    why: 'See where people live and how panels and segments overlap.',
    where:
      'MADP’s unique-person records; each person is placed once by source precedence. Small cells are hidden.',
    how: ['Filter by panel and segment.', 'Read the country, state and city tables, then the overlap grid.'],
  },
  '/panellists': {
    why: 'Find a person across all panels and see their memberships in one place.',
    where: 'MADP’s unique-person records. Contact details are masked; opening a profile is logged.',
    how: [
      'Search or filter by panel, segment or minor status.',
      'Open a person to see each panel account, consent and answers you are allowed to see.',
    ],
  },
  '/identity': {
    why: 'Review accounts on different panels that look like the same person.',
    where:
      'MADP’s match suggestions. Merging joins people, never panels: each panel keeps its own membership, consent and rewards.',
    how: ['Compare the two records.', 'Merge or keep apart with a reason. Every merge can be undone.'],
  },
  '/activity': {
    why: 'See what is happening on T2O, MFR and MHO right now: sign-ups, survey completes, redemptions and new tickets in one list.',
    where:
      'Sign-ups, completes and redemptions come from MADP’s synced copy of each panel (after each sync). New tickets come straight from each panel’s admin API. Only panel, segment, country, survey, points and times are shown.',
    how: [
      'Leave the screen open: it checks every 20 seconds and plays a sound for new lines (turn it off with the speaker button).',
      'Use the chips to show only some kinds or some panels.',
      'Click a line to open the matching screen for that panel.',
    ],
  },
  '/daily-summary': {
    why: 'See in one minute how yesterday went on T2O, MFR and MHO: sign-ups, survey completes, points and redemptions, each compared with the day before.',
    where:
      'MADP’s synced copy of each panel, counted by India time (midnight to midnight). Counts only: no names or e-mails.',
    how: [
      'It opens on yesterday. Use Day before, Next day or the date box to look at another day.',
      'The bars are 14 days of sign-ups and the line is survey completes; the brightest bar is the day shown.',
      'Open Members or Live activity from a panel card for the people behind the numbers.',
    ],
  },
  '/alert-rules': {
    why: 'Get told when something unusual happens on a panel, such as a sign-up spike or a day with too few survey completes.',
    where:
      'Your own rules, checked against MADP’s synced copy of each panel every two minutes while the console is open. Nothing is sent outside the console.',
    how: [
      'Add a rule: what to watch, which panel, the last hour or day, above or below which number.',
      'The amber siren next to the bell lights up and chimes when a rule fires.',
      'Mute a rule for 4 hours, turn it off, edit it or remove it on this screen.',
    ],
  },
  '/members': {
    why: 'Look up and help a member of the brand picked at the top.',
    where:
      'The panel itself, through its signed admin API. E-mail and phone stay masked unless you have the PII permission and give a reason.',
    how: [
      'Search by name, id, e-mail or phone, or type in the filter under any column heading and press Enter.',
      'Click a column name to sort by it; click again to flip the order.',
      'The New members tile at the top counts sign-ups since you last pressed Seen. The bell at the top right shows every panel, with a sound.',
      'Open the member to see points, profiles and history, or to make an audited change.',
    ],
  },
  '/members/archive': {
    why: 'Bring back a member who was deleted or archived by mistake, or remove a deleted member for good.',
    where:
      'The panel of the brand picked at the top, through its admin API. A delete only hides the member; nothing is erased until a permanent delete.',
    how: [
      'Deleted: members deleted from the duplicates page, the members list or a member page. Restore works for 30 days after the delete.',
      'Permanent delete removes the member record and profile answers for good. It needs a reason, typing DELETE, the privacy permission, and a different admin from the one who deleted the member.',
      'Archived: members the six-month check archived for inactivity. Restore makes them active again.',
      'Deleted content: audiences, surveys, messages, help articles, rewards, offers, draws, tasks and stories deleted from their screens. Restore or delete permanently the same way.',
    ],
  },
  '/question-bank': {
    why: 'Keep the brand’s question library: wording, options and rules.',
    where: 'The panel’s question bank, through its admin API. Teen guardrails are enforced by the panel.',
    how: [
      'Search a question and open it to edit; the key never changes once answered.',
      'Import a JSON or Excel bank: it is a dry run until you choose to write.',
    ],
  },
  '/profiles': {
    why: 'Set which profiles each segment sees, in what order, and the points they pay.',
    where: 'The panel’s profiles, through its admin API.',
    how: [
      'Pick a segment.',
      'Reorder, switch profiles on or off, and set points (empty means the default of 50).',
      'About You lock: list the profiles a member must finish before surveys and the other profiles open. The panel enforces it, also on survey links.',
    ],
  },
  '/profile-prompt': {
    why: 'Politely asks members at login to finish their profile, and takes them straight to the question that is left.',
    where:
      'The panel’s member area. The panel checks each member’s live answers and decides who sees it; MADP only holds the switches, the words and the days, and reads the counts.',
    how: [
      'Switch on the segments that should get it. Every segment is off at first.',
      'Change the words and check the preview. {name} becomes the first name, {left} the number of questions left.',
      'Set how often it may come back, and how long it stays quiet after “Later”.',
      'Save with a reason, then watch how many members saw it, opened it and finished.',
    ],
  },
  '/special-events': {
    why: 'Every dashboard dresses itself for festivals, national days and awareness days, each with its own animated design, and goes back to normal by itself.',
    where:
      'All member dashboards of the three panels and this console. MADP holds the calendar and sends it to the panels; no personal data is used, only the country and type of dashboard.',
    how: [
      'Nothing needs switching on by hand. Major festivals start 7 days early, other days on the day itself.',
      'Pick any date in the preview to see what a dashboard will show then.',
      'Click an event to see its design, switch it off, change its priority or correct its date.',
      'Use the manual override only for exceptions: one event everywhere, or a pause, until a day you choose.',
      'An event you add gets its own design and appears on every dashboard by itself.',
    ],
  },
  '/questionnaires': {
    why: 'Change a profile’s pages, questions and show-if logic safely.',
    where: 'Drafts stay in MADP; after a second admin approves, the change is written to the panel.',
    how: [
      'Open a profile and edit its draft.',
      'Ask a second admin to approve; only then does the panel receive it.',
    ],
  },
  '/segments': {
    why: 'Manage the panel’s own sign-up segments and saved audiences.',
    where:
      'The panel’s segments, through its admin API. MADP’s cross-panel segments are on Audience segments.',
    how: [
      'Change a segment’s sign-up rules with a reason (they apply to new sign-ups).',
      'Build an audience from filters and count it.',
    ],
  },
  '/surveys': {
    why: 'See one brand’s surveys, or all panels together, and invite members to one.',
    where:
      'The panel’s surveys, through its admin API. Inviting never sends e-mail while the e-mail switch is off. Surveys sent from Supply360 are in their own list, to look at only: Supply360 runs them.',
    how: [
      'With All brands at the top, pick a panel, or All panels to see every panel’s surveys in one list.',
      'Open a survey.',
      'Count invitations in a dry run first, then invite.',
      'Open a Supply360 survey to see which members got it, opened it and completed it.',
    ],
  },
  '/points': {
    why: 'Second-person check on large points changes, and points held while they are checked.',
    where:
      'The panel’s points ledger, live on T2O, MFR and MHO. Changes at or above the brand’s four-eyes amount wait here. Open holds are listed below them.',
    how: [
      'Open a waiting adjustment.',
      'Approve or reject it; you can’t decide your own.',
      'To hold points, press Hold on a line of the member’s Points ledger. Release the hold here to give the points back.',
    ],
  },
  '/quality': {
    why: 'Spot low-quality members and suspicious referral patterns.',
    where: 'The panel’s quality scores and referrals. Nothing here changes data.',
    how: ['Sort by score.', 'Change a score on the member page, with a rule and a note.'],
  },
  '/quality-thresholds': {
    why: 'Decide every number behind a panel’s quality score from one place: the flag limit, the points each rule takes off, a new survey’s minimum score, the tiers, and what a finished profile or survey adds.',
    where:
      'Saved in MADP per panel. MADP’s own numbers apply as soon as a second admin approves; the panel’s numbers are sent to the panel when it supports it (Panel API Contract 1.7.0), otherwise they wait in MADP.',
    how: [
      'Pick the brand at the top.',
      'Change the numbers and write why.',
      'A second admin approves or rejects it.',
      'Every step is in the audit log with the old and new values.',
    ],
  },
  '/experts': {
    why: 'Verify professionals who asked to be shown as experts.',
    where: 'The panel’s expert requests. Every look and decision is audited; nothing is e-mailed.',
    how: [
      'Check the LinkedIn profile and work e-mail domain by hand.',
      'Verify, or decline with a note the member sees.',
    ],
  },
  '/team-chat': {
    why: 'Members write to the team from the Messages page of the member area. Until now nobody could read those chats from MADP; this is where they are answered.',
    where:
      'Read live from the panel (Panel API Contract 1.13.0). MFR has the chat today; T2O and MHO members use the help desk instead, so their questions land on the Support inbox and the Ticket desk. MADP keeps no copy. Every look, answer, close and assign is in the audit log, without the words.',
    how: [
      'Pick the brand at the top. "Needs us" shows open and waiting chats; Unread only and Late only narrow it.',
      'Open a chat: its unread messages are marked read. Write the answer and press Send, or Send and close when it is done.',
      'The member sees the answer on their Messages page. An e-mail goes too only if the panel has its chat e-mail switch on.',
      'Assign a chat to a teammate, or reopen a closed one, from the bar under the answer box.',
    ],
  },
  '/ratings': {
    why: 'Members rate the panel with 1 to 5 stars and a few words from the About section of its site. A rating only shows on the site after an admin approves it, so this is where they are checked.',
    where:
      'Read live from the panel (Panel API Contract 1.12.0). Approving shows the rating on the panel’s site; rejecting hides it. Both can be changed later, always with a reason. No points move and nothing is e-mailed. Every look and decision is in the audit log; MADP keeps no copy.',
    how: [
      'Pick the brand at the top, then Waiting, Approved, Rejected or All, and a star count if you like.',
      'Read the words. Approve the fair ones, reject spam, abuse or personal details.',
      'To take a live rating down, open Approved and reject it with a reason.',
      'An old panel build says it needs the update; nothing is changed then.',
    ],
  },
  '/connect': {
    why: 'SampConnect sits in every member dashboard: people, messages, games and learning. Everything about it is run from this one section, so nobody needs a second admin account.',
    where:
      'Each card opens one part of it; the same parts are in the menu on the left. You see the parts you have a right to. Messages between members can’t be read here.',
    how: [
      'Press a card to open it, or one of its small buttons to go straight to that screen.',
      'Settings & log has the main switch. Off: nobody can open SampConnect, and nothing is deleted.',
      '“Open SampConnect” opens it for yourself, as a member of the team.',
      'A Super Admin gives each part to other admins in Users.',
    ],
  },
  '/connect/accounts': {
    why: 'Every member needs one SampConnect account, however many panels they are on. MADP makes them, so nobody signs up or has another password.',
    where:
      'Made from MADP’s own people. SampConnect never learns an e-mail, a phone number, an answer or the name of a member type.',
    how: [
      'Do a dry run first. It only counts.',
      'Then make the accounts, and switch on “by themselves” for new members.',
      'Press a state, such as “Said no”, to see who is in it.',
      'Failed ones are tried again by themselves; the button tries them now.',
    ],
  },
  '/connect/active': {
    why: 'Shows how many members really use SampConnect, not only how many have an account.',
    where: 'Counted by SampConnect. Someone on two panels counts in both, and once in the total.',
    how: [
      'Read the last 24 hours, 7 days and 30 days at the top.',
      'Compare the panels in the table.',
      'The list of days shows visits, new connections and messages. Only counts: nobody can read messages.',
    ],
  },
  '/connect/people': {
    why: 'Find where the account of one person stands, and close SampConnect for somebody who breaks the rules.',
    where:
      'MADP’s list with the last answer of SampConnect. Names are not shown; every look is in the audit log.',
    how: [
      'Pick a state, or search a member id or MADP person id.',
      'Open the person to see who it is.',
      'Suspend closes SampConnect for them at once and asks for a reason. Their panel account stays.',
    ],
  },
  '/connect/panels': {
    why: 'Each panel gets SampConnect by its own switch, when it is ready.',
    where:
      'Passed on to SampConnect and the panels at once. Every change is in the audit log with its reason.',
    how: [
      'Update the privacy page of the panel and confirm it here.',
      'Then switch the panel on. Health panels are always Join only.',
      '“New launch key” is for when a key may have leaked.',
      '“New surveys and profiles” tells members about them in the panel’s bell and inside SampConnect. Only that something new came, never its name.',
    ],
  },
  '/connect/community-posts': {
    why: 'Community Posts are the news and stories members read in SampConnect. Only MADP writes them.',
    where:
      'The posts are kept by SampConnect. Passed on to SampConnect and the panels at once. Every change is in the audit log with its reason.',
    how: [
      'Write a post, choose who sees it, and publish it now or on a date.',
      'Communities sort the posts; change their names and order here.',
      'Open the comments of a post to remove what does not belong there.',
    ],
  },
  '/connect/news': {
    why: 'Daily News is a page of SampConnect. Here our own team writes news for it.',
    where:
      'Our stories are kept by SampConnect and stand among the others as “From our team”, in the app and in every panel. Every change is in the audit log.',
    how: [
      'Write a headline and the story, choose a category, and publish now or on a date.',
      'Leave the country empty to show it in every country.',
      'A story is out for 7 days. Hide takes it away at once; Delete is for good.',
    ],
  },
  '/connect/news/sources': {
    why: 'The other stories come from free sources that allow it. Here they are switched on and off.',
    where:
      'SampConnect reads them every 30 minutes and saves none of their stories. Every publisher is named with its licence.',
    how: [
      'Switch a source off and its stories leave Daily News at once.',
      'To add one, try its feed, read its terms, and confirm that a company may show it without asking.',
      '“Not answering” shows sources that failed the last time.',
    ],
  },
  '/connect/news/stories': {
    why: 'Shows what the sources published in the last 7 days.',
    where: 'Straight from the memory of SampConnect. Nothing here is saved, in MADP or in SampConnect.',
    how: ['Hide a story that does not belong there.', 'Pin one to keep it at the top.'],
  },
  '/connect/legal': {
    why: 'Terms, Network offers, privacy policy and the words beside the sign-up box, in English and Hinglish, without a developer.',
    where:
      'The sign-up, sign-in and terms pages of SampConnect, and the register and sign-in pages of SampTrek. Kept by SampConnect; every change is in the audit log. Survey panel members have terms of their own, which are not changed here.',
    how: [
      'Pick a part and a language, change the words and look at the preview.',
      'Save the draft. Nobody outside MADP sees it.',
      'Publish it with a line on what changed. It becomes the next version.',
      'To go back, look at an older version, put it in the editor, save and publish it.',
    ],
  },
  '/connect/ready-messages': {
    why: 'Greetings and conversation starters, so nobody has to begin with an empty box. People pick one and press send; nothing is ever sent by itself.',
    where:
      'With every connection request, and in every chat, group, game and support chat of SampConnect: in the app and in every panel. Kept by SampConnect; every change is in the audit log.',
    how: [
      'Switch a message off and people stop seeing it within 5 minutes.',
      'Add your own, or change one: always in English and Hindi, up to 160 characters.',
      'Groups marked “Work” are not shown to members of the panels, who have a personal account.',
    ],
  },
  '/connect/profiles': {
    why: 'Decides what members can show about themselves, and who gets the blue tick.',
    where:
      'Passed on to SampConnect and the panels at once. Every change is in the audit log with its reason.',
    how: [
      'Titles that wait for a check are at the top. Accept or refuse each one.',
      'Switch badges, own badges and the blue tick on or off.',
      'Choose the tabs and filters of the People Network, and the lists of details and badges.',
    ],
  },
  '/connect/jobs': {
    why: 'Members post jobs for each other. Here you set the rules and take down what is not right.',
    where:
      'Read live from SampConnect. Who applied and what they wrote are only for the person who posted the job; MADP never gets them. Nobody can upload a CV or a file.',
    how: [
      'Set the rules at the top.',
      'Look through the open jobs, or search a title or company.',
      'Open “To check” and put a good job online, or take it down.',
      'Remove a job with a reason. It can be restored.',
      'Give a company the verified tick only after you checked it yourself.',
    ],
  },
  '/connect/live-now': {
    why: 'LIVE NOW shows members who else is online, so they can meet and connect. Here you switch it on or off and set what holds for everybody.',
    where:
      'Passed on to SampConnect at once; the panels need nothing. A member’s own choice (hide me, only my connections, appear offline) always wins.',
    how: [
      'Switch the section on or off.',
      'Choose who finds members who chose nothing themselves, and after how long an unused screen drops out.',
      'Write a reason and save. It counts for every panel.',
    ],
  },
  '/connect/games': {
    why: 'Games, Brain Arena, streaks and rankings bring members back. Here each of them, and each ranking board, has its own switch.',
    where:
      'Passed on to SampConnect and the panels at once. Every change is in the audit log with its reason. Scores are kept while something is off.',
    how: [
      'Switch a section or a board on or off.',
      'Write a reason and save. It counts for every panel.',
      'To hide a section for one member type only, use Settings & log.',
    ],
  },
  '/connect/notifications': {
    why: 'Members should hear what matters and nothing else. Here you decide which kinds they get, which make a sound, and how many a day.',
    where:
      'Passed on to SampConnect at once, for the full app and every panel. Every change is in the audit log with its reason. What a member switched off themselves stays off.',
    how: [
      'Switch a kind off, or leave it on without a sound: then it only waits in the bell.',
      'Set how many less urgent sounds one member hears in a day.',
      'Support Team, messages and account safety are always told.',
    ],
  },
  '/connect/reports': {
    why: 'Members report what is wrong, and SampConnect hides what looks wrong until you decide.',
    where: 'Read live from SampConnect. Every look at a report, photo or video is in the audit log.',
    how: [
      'Start with Open. Look at the words, photo or video.',
      'Press “It’s fine”, remove it, or suspend the person, with a note.',
      '“Acted on” and “Nothing wrong” show what was decided before.',
    ],
  },
  '/connect/settings': {
    why: 'The connection to SampConnect, its main switch and the rules for everybody.',
    where:
      'MADP passes every setting to SampConnect and the panels (Panel API Contract 1.23.0). Every change is in the audit log with its reason.',
    how: [
      'First time: paste the code of SampConnect’s Console and save.',
      'Choose what members can do. The main switch opens SampConnect for everyone.',
      'Under “Sections by member type” hide sections for one type.',
    ],
  },
  '/connect/log': {
    why: 'Shows what was done in SampConnect, by whom and when.',
    where:
      'Written by SampConnect itself. MADP’s own Security audit has the same changes with their reasons.',
    how: ['The newest is at the top; press Older for more.', '“A member” means a member did it themselves.'],
  },
  '/connect-duplicates': {
    why: 'One person has one SampConnect account, and it opens from one panel. Here you see members with accounts on several panels, find two SampConnect accounts with the same e-mail, and make them one.',
    where:
      'MADP decides the panel and tells the panels and SampConnect. SampConnect compares e-mails with a secret key, so no e-mail address leaves MADP. The member never sees the name of another panel. Every change is in the audit log with its reason.',
    how: [
      'Which panel opens it: the panel account that was made first, by itself. If that one is closed, or SampConnect is off on that panel, the next one opens it.',
      'Pick another panel in the list, write a reason and press Save. It stays until you change it. Chats, connections and points stay the same.',
      'Same e-mail twice: press “Look and compare” first, then “Make them one account”. Nothing is deleted, and for 30 days you can undo it under “Made one”.',
      'Accounts of teens are never made one. A company login can only be joined by the person, signed in to both.',
      'Two different people can share one e-mail address, for example in a family. When you are not sure, leave them.',
    ],
  },
  '/connect-access': {
    why: 'Here you decide who may use SampConnect: by country, by panel, by member type, by any mix of these, and for single members. Their panel account, surveys and points are never touched.',
    where:
      'MADP decides and the servers carry it out. Who may not use SampConnect has no menu, button, bell or pop-up for it, a direct link is refused, and nobody finds them there. Nothing is deleted, so switching on again brings everything back. New members follow the same settings.',
    how: [
      'Tick countries on or off, one by one or a whole region, then press “Save changes”. Members notice nothing yet.',
      'The box “Saved, not live yet” shows what changes and for how many people. Write a reason and press “Apply settings”.',
      'Combined rules are for a mix, such as “off for HCP in Germany”. The most exact rule decides.',
      'Single members: always on or always off for people you name, alone or as a group. It works at once.',
      'Country check shows who opened SampConnect from another country than their profile says. It closes nobody.',
      'Teens are off and see nothing of SampConnect. To open it for them, switch Teens on under “Panels & member types”, or add a rule that names Teens and a country. Before it goes live you confirm a warning, and each teen needs a parent’s yes. “Teens & parents” shows who still waits, who said yes and who said no.',
      'Parents who gave their permission before SampConnect was there: on “Teens & parents” tick them or filter by panel and country, press “Check who can be asked”, read the mail, then send. New parents see the same question right after the consent form, and the automation there can remind those who left it open. It is off until you switch it on.',
    ],
  },
  '/benefits': {
    why: 'What members do with their SampConnect points: rewards taken, cards and wheels played, partner offers opened, and whether your stock covers the points people hold.',
    where:
      'SampConnect keeps the points, the stock and the codes and decides every draw; MADP is the only place anything is set. Every change is in the audit log.',
    how: [
      'Look at “Needs you” first: requests that wait for a yes, and rewards that are out or nearly out of stock.',
      'Narrow by date, country, who, category, brand, campaign or state, and download the days as Excel or CSV.',
      '“Points held” compares everything members could still use with everything you have to give.',
    ],
  },
  '/benefits/rewards': {
    why: 'Every voucher, coupon and partner offer members can get for their points, with its brand, price, stock, countries and dates.',
    where:
      'SampConnect keeps the points, the stock and the codes and decides every draw; MADP is the only place anything is set. Every change is in the audit log.',
    how: [
      'Add the brand, then the reward, then upload its codes as a CSV file or paste them. The check runs before anything is added.',
      'A reward without stock says “Out of stock” by itself and opens again when you add codes.',
      '“Prize only” rewards can’t be taken for points; use them in scratch cards and wheels.',
      'Archive keeps the history. Nothing members already have is taken away.',
    ],
  },
  '/benefits/games': {
    why: 'Make scratch cards and wheels: the results, their chances, how many there are, and when a member gets a turn.',
    where:
      'The server of SampConnect draws; the picture on the screen only shows the answer. Members see the real chances.',
    how: [
      'Choose a prize and a weight for every result. The chance in percent changes while you type.',
      'A turn opens by itself after a number of points, without taking any, or costs points: you choose.',
      'They stay closed until they are switched on in Reward settings, with your lawyer’s yes.',
    ],
  },
  '/benefits/orders': {
    why: 'Everything members took or won, and the requests that wait for you: rewards you deliver yourself, and those a safety check stopped.',
    where:
      'SampConnect keeps the points, the stock and the codes and decides every draw; MADP is the only place anything is set. Every change is in the audit log.',
    how: [
      'Open “Being checked” and answer each request. A yes delivers it, a no gives the points back at once.',
      'Search by the reference the member sees, or narrow by reward, brand, country or date.',
      'Codes of members are never shown here.',
    ],
  },
  '/benefits/rules': {
    why: 'What brings SampCoins: how much each level of a game pays, what the way somebody plays changes, streaks, and the most one person can earn in a day, a week and a month.',
    where:
      'SampConnect keeps these rules and pays by them; a game is always checked on its server. SampCoins earned before a change stay as they are. Every change is in the history below and in the audit log.',
    how: [
      'Change a number, then press “Try it out”: made-up members play for 30 days under today’s rules and under yours. Nothing is saved by that.',
      'Write why, then press Save. The new rules work from that moment.',
      'A harder level can’t pay less than an easier one.',
      'Losing, leaving and skipping never pay, whatever is set here.',
      'Who may change it: Users → the role → “Rewards & benefits: how SampCoins are earned”.',
    ],
  },
  '/benefits/ranks': {
    why: 'The ten Games ranks, the ten Brain Arena ranks, the streak titles and the achievements: their names, what is needed for each, their emblems and the SampCoins they bring.',
    where:
      'SampConnect keeps them and shows them to members right after you save. A rank comes only from checked results: SampCoins never buy one and a rank pays none. What a member earned before stays.',
    how: [
      'Change a name, the rating a rank starts at, or its emblem.',
      'A streak title pays its SampCoins once, on the day it is reached.',
      'Switch an achievement off and nobody new gets it; those who have it keep it.',
      'Write why, then press Save. It is kept in the audit log.',
      'Who may change it: Users → the role → “Rewards & benefits: ranks & achievements”.',
    ],
  },
  '/benefits/settings': {
    why: 'The switches, limits, safety checks, notices and terms of the whole section.',
    where:
      'SampConnect keeps the points, the stock and the codes and decides every draw; MADP is the only place anything is set. Every change is in the audit log.',
    how: [
      'Everything starts closed. Open the section first, then let members use points.',
      'Every card has a Save of its own.',
      'Scratch cards and wheels need the lawyer’s yes, the countries where they are open, and the places that stay closed.',
      'Changed terms are asked of every member again.',
    ],
  },
  '/connect-security': {
    why: 'Members can share anything they like: phone numbers, e-mail addresses, codes and links. Only a link that is known to be dangerous is taken out. Here you see what was removed or reported, and decide.',
    where:
      'SampConnect checks every link on its own server, against free lists of dangerous websites it downloads itself and against your two lists below. No message is ever sent to another company. MADP sees the website, who sent it and the reason, never the words of a message. Every look at a full address and every decision is in the audit log.',
    how: [
      'To decide: a member reported a link, or says that a link was removed by mistake. Look at the record, then press “It is dangerous” or “It is safe”.',
      'Tick “the whole website” when every page of it is dangerous or safe, not only this one.',
      'Trusted websites open at once, without a question. Leave out websites where anybody can make a page.',
      'An unknown website is never stopped: the reader sees “This website is not verified” and may continue.',
      'Who may see this screen: Users → the role → “SampConnect link security”.',
      'No list knows every dangerous website. A brand-new one passes with the warning until somebody reports it.',
    ],
  },
  '/library': {
    why: 'The free e-books, comics and children’s stories members read in SampConnect, at a glance: how many, in which languages and genres, and what waits for you.',
    where:
      'SampConnect keeps the books, the files and the readers’ notes; MADP is the only place they are managed from. Every change is in the library’s history and in the audit log.',
    how: [
      'Look at “Needs you” first: books waiting for approval, reports and links that stopped working.',
      'Click a number, a language or a genre to see those books.',
    ],
  },
  '/library/books': {
    why: 'Every book in the library, with search and filters, to publish, schedule, unpublish, archive or remove one or many.',
    where:
      'SampConnect keeps the books, the files and the readers’ notes; MADP is the only place they are managed from. Every change is in the library’s history and in the audit log.',
    how: [
      'Filter by status, language, genre, age or licence, or search a title, an author or an ISBN.',
      'Tick some books and choose what to do with them. A book that misses something stays where it is, and the reason is shown.',
      'Open a book to change its details, its cover or its file. Bookmarks, notes and reading places are kept.',
      'In “Look inside”, open a chapter to write its key points, words to know and a question. Readers see them below the chapter.',
    ],
  },
  '/library/upload': {
    why: 'Add books with one template for every language and genre: one at a time, many files together, or a spreadsheet.',
    where:
      'EPUB, HTML, PDF and comics (CBZ, ZIP or pictures) are read in your browser and sent to SampConnect in small parts. Only upload what is in the public domain, freely licensed, or yours.',
    how: [
      'One book: fill in the template, add the file and the cover, then save a draft, send it for approval, publish it or give it a date.',
      'Many files: drop them together with their covers; a cover with the same file name finds its book by itself.',
      'Spreadsheet: download the sheet, fill it in, and look at the check before anything is added.',
    ],
  },
  '/library/categories': {
    why: 'Make genres, subgenres, age groups and collections yourself, for example “Indian Folk Tales”, without a developer.',
    where:
      'SampConnect keeps the books, the files and the readers’ notes; MADP is the only place they are managed from. Every change is in the library’s history and in the audit log.',
    how: [
      'Genres: add one, or put it inside another as a subgenre. Switch off what members should not see.',
      'Collections: choose books one by one, or by language, genre and age, and show them as a row on the E-Books home page.',
    ],
  },
  '/library/languages': {
    why: 'Choose the languages books can be in, and add new ones.',
    where:
      'SampConnect keeps the books, the files and the readers’ notes; MADP is the only place they are managed from. Every change is in the library’s history and in the audit log.',
    how: [
      'Add a language with its code and its own name. It appears in the upload template at once.',
      'Members see a language only when it has a published book.',
    ],
  },
  '/library/template': {
    why: 'One template for all uploads. Decide which fields are mandatory, optional or not shown.',
    where:
      'SampConnect keeps the books, the files and the readers’ notes; MADP is the only place they are managed from. Every change is in the library’s history and in the audit log.',
    how: [
      'Mark a field mandatory, optional or hidden. Title, language, genre, file, licence and source are always mandatory.',
      'Give starting values, so a series of books needs less typing.',
    ],
  },
  '/library/reports': {
    why: 'Readers can report a problem with a book: wrong text, a missing page or a question about its rights.',
    where:
      'SampConnect keeps the books, the files and the readers’ notes; MADP is the only place they are managed from. Every change is in the library’s history and in the audit log.',
    how: [
      'Read the report and open the book.',
      'Correct, unpublish or remove the book, then settle the report with a short note.',
    ],
  },
  '/library/history': {
    why: 'Who did what in the library, and when.',
    where:
      'SampConnect keeps the books, the files and the readers’ notes; MADP is the only place they are managed from. Every change is in the library’s history and in the audit log.',
    how: ['Search a title or an action. Nothing here can be changed or deleted.'],
  },
  '/languages': {
    why: 'The language courses members learn from in SampConnect → My Library, at a glance: what there is, what waits for you and which languages are asked for.',
    where:
      'SampConnect keeps the courses, the voices and what members learned; MADP is the only place they are managed from. Every change is in the history and in the audit log.',
    how: [
      'A prepared course loads as drafts. It was written with the help of AI, so somebody who knows the language checks it first.',
      'Beta shows a course to members before it is checked, and SampConnect tells them so. Switch it off to show only what is published.',
      'The way to members: draft, check, approved, published. The one who approves can’t publish. “Send all”, “Approve all” and “Publish all” do it for a whole language.',
      'Leave “Check speech with the browser” off unless you want it: in Chrome the voice of the member goes to Google.',
    ],
  },
  '/languages/list': {
    why: 'Which languages can be learned or asked for. A new one needs no developer.',
    where:
      'SampConnect keeps the courses, the voices and what members learned; MADP is the only place they are managed from. Every change is in the history and in the audit log.',
    how: [
      'Add a language with its code, its own name and its letters.',
      'Members can start it once it has a published course, or one open as Beta; until then they can ask for it.',
      'Hide a language to take it away from everybody. What they learned is kept.',
    ],
  },
  '/languages/content': {
    why: 'Every course, lesson, word, sentence, grammar topic, conversation, reading and translation, to add, change and publish.',
    where:
      'SampConnect keeps the courses, the voices and what members learned; MADP is the only place they are managed from. Every change is in the history and in the audit log.',
    how: [
      'Choose a language and a lesson to see the lesson with everything it teaches.',
      'The same meaning has the same key in every language. That is why each language can be learned from any other.',
      'A published entry that you change stays as it was for members until the change is checked and published.',
      'Publishing a lesson takes along the approved words and sentences it teaches.',
    ],
  },
  '/languages/review': {
    why: 'For teachers and native speakers: say whether each entry and each voice is right, before a member learns it.',
    where:
      'SampConnect keeps the courses, the voices and what members learned; MADP is the only place they are managed from. Every change is in the history and in the audit log.',
    how: [
      'Give a teacher only the right “Language Universe checking” in Users; the rest of MADP stays closed for them.',
      'Choose the language and a lesson, open an entry or tick many, and approve them, or send them back with what is wrong.',
      '“No recording” shows words and sentences without an approved voice.',
    ],
  },
  '/languages/files': {
    why: 'A whole course as one file, or a sheet of words and sentences, in and out.',
    where:
      'SampConnect keeps the courses, the voices and what members learned; MADP is the only place they are managed from. Every change is in the history and in the audit log.',
    how: [
      'Choose the file and look what it would change. Only then import it; everything arrives as drafts.',
      'An entry that is refused is named with the reason, and the others still come in.',
      'An export waits for a second admin, like every download.',
    ],
  },
  '/languages/reports': {
    why: 'What learners say is wrong in a lesson.',
    where:
      'SampConnect keeps the courses, the voices and what members learned; MADP is the only place they are managed from. Every change is in the history and in the audit log.',
    how: [
      'Open the entry, correct it and send it to the check.',
      'Settle the report with a short note for the team.',
    ],
  },
  '/languages/history': {
    why: 'Who did what with the courses, and when.',
    where:
      'SampConnect keeps the courses, the voices and what members learned; MADP is the only place they are managed from. Every change is in the history and in the audit log.',
    how: ['Choose a language to see only its changes. Nothing here can be changed or deleted.'],
  },
  '/connect-support': {
    why: 'Every member has a chat with their panel’s support team in SampConnect: “T2O Support Team”, “MFR Support Team” or “MHO Support Team”. All questions arrive here, in one place.',
    where:
      'Read live from SampConnect; MADP keeps no copy. The member sees the team’s name, never yours. Files are up to 1 MB, in both directions. Every look, answer and change is in the audit log, without the words.',
    how: [
      'Pick a panel at the top, or all of them together. “Needs an answer” shows who waits longest first.',
      '“Late” shows questions older than 24 hours. The number next to this screen in the menu is how many members wait.',
      'Open a chat, press Take it or give it to somebody under Assigned to. “My chats” shows yours.',
      'Write the answer, add a file if it helps, and press Send, or Send and resolve.',
      'The member sees it in SampConnect, and the bell of their dashboard says there is an answer.',
      'The member sees “Resolved” too. A resolved chat opens again by itself when the member writes.',
    ],
  },
  '/connect-support/everybody': {
    why: 'News that every member of a panel should have: one message, and it stands in each member’s chat with their support team.',
    where:
      'SampConnect sends it and keeps it; MADP counts, sends and takes back. Members see “T2O Support Team” (or MFR, MHO), never your name. Only admins with this right see the screen, and the audit log says who sent what where, without the words.',
    how: [
      'Pick one or more panels. The number of members who would get it is shown at once.',
      'Write the message. A file of up to 1 MB and a button with a link are optional.',
      'Press Check and send, look at the preview and the number, then press Send.',
      '“Take back” removes it from every chat. Members who join later don’t get old messages.',
      'When a member answers, only that member’s chat shows up in SampConnect support.',
    ],
  },
  '/connect-grievances': {
    why: 'Members can complain to the Grievance Officer in SampConnect, under Settings. Each complaint gets a ticket number, and the law gives it a time limit.',
    where:
      'Read live from SampConnect; MADP keeps no copy. The first answer is due within 24 hours and the solution within 7 days. The member sees “Grievance Officer”, never your name. Every look and answer is in the audit log, without the words.',
    how: [
      '“Open” shows what is due first. “Late” shows what passed its time.',
      'Open a complaint, write the answer and press Send. The first answer acknowledges it.',
      'When it is settled, write what was done and press “Send and mark as solved”.',
      'The member sees the answer in SampConnect, and the bell of their dashboard says so.',
    ],
  },
  '/connect/open': {
    why: 'The team has SampConnect too: Administrator and Team accounts open it as themselves, without another password.',
    where:
      'It opens SampConnect in a new tab with an address that works once, for one minute. Only your name is passed on.',
    how: [
      'Press Open SampConnect. The first time, press Join there if you want members to find you.',
      'Admins who may publish can also hold official live sessions.',
    ],
  },
  '/social-rewards': {
    why: 'Members post, share a story or make a reel or video about the panel and earn points. Here you set what they can do and what it pays, check what they sent, and see every credit.',
    where:
      'The panel’s Social Media Rewards section (Panel API Contract 1.18.0). The panel takes the submissions; only MADP approves them and releases the points, each with its own transaction id. Every look, decision and credit is in the audit log.',
    how: [
      'Settings: choose the activities per segment, the points, the official accounts and the pop-up, then switch the section on.',
      'Waiting: click the link under Proof (it opens in a new tab) or the screenshot, click the member’s name for the details, read the warnings, then approve with the final points, reject, or ask the member to correct it. Both of those reasons are shown to the member.',
      'The points go out by themselves once the days since the submission are over. If nobody can say the post stayed public, it comes back as “Final check”.',
      'Credited: every payment with its transaction id.',
    ],
  },
  '/social-follows': {
    why: 'Members follow the panel on Instagram, Facebook, LinkedIn, YouTube or X and send their username with a screenshot to earn bonus points. This is where those requests are checked, so they no longer sit unseen on the panel.',
    where:
      'Read live from the panel (Panel API Contract 1.11.0). Approving credits the page’s points once on the panel; at or above the brand’s four-eyes amount a second admin must approve too. Every look and decision is in the audit log. MADP keeps only who, platform and status, for the Panellists “social follow verified” filter.',
    how: [
      'Pick the brand at the top, then Waiting, Approved, Rejected or All, and a platform if you like.',
      'Open a request to see the screenshot and the handle; check the handle follows the page.',
      'Approve or reject with a reason. Approved is final; a rejected member can send it again.',
      'An old panel build says it needs the update; nothing is changed then.',
    ],
  },
  '/rewards': {
    why: 'Handle redemptions, the catalogue, prize draws and bonus offers.',
    where: 'The panel’s rewards. Nothing pays anyone: “Mark paid” records a payment the team made by hand.',
    how: [
      'Work through the redemption queue.',
      'Edit the catalogue and offers; large payments need a second admin.',
    ],
  },
  '/prize-machines': {
    why: 'Set up the claw, lift and spiral prize games per segment.',
    where:
      'The panel. Members see a machine only while it is live, their country is cleared and the Prize machines switch is on.',
    how: ['Set prizes, odds, plays per day and countries.', 'Save with a reason.'],
  },
  '/engagement': {
    why: 'Run polls, teen creative tasks, challenges, ideas, stories and streaks.',
    where:
      'The panel. Teen copy may not mention money; teen ideas are seen only by moderators until approved.',
    how: ['Pick a feature tab.', 'Create, moderate or switch items on and off.'],
  },
  '/teens': {
    why: 'Handle members turning 18: guardian consent ends and the adult terms must be accepted.',
    where: 'The panel’s teen accounts. Guardian details are masked.',
    how: [
      'See who turns 18 soon and who is paused.',
      'Move a member now or close an account, with a reason.',
    ],
  },
  '/parents': {
    why: 'See every parent next to their teen, and which surveys the parent got. Ask parents whether they want surveys too.',
    where:
      'T2O, MFR and MHO tell MADP which parent stands behind each active permission, with every sync. Survey counts come from Supply360.',
    how: [
      'New parents are asked on the consent page for their teen, and their answer shows here by itself.',
      'For parents who gave the permission earlier, or left the question open: tick them, or filter by panel, country and answer. Then press Check who can be asked, and Send. They answer with the button in the mail.',
      'Automation asks new parents by itself. Turn it on per panel, then pick after how many days, how often and for which countries. It stays off until you turn it on.',
      'After a yes, the parent’s page offers a free account on that panel. “Also members” counts parents who have one.',
      'In Supply360 pick the audience Parents: only those who said yes are matched. Reminders work as for adults.',
      'Mark as no when a parent tells the team they want none. Only the parent can say yes.',
      'When the permission ends or the teen turns 18, the parent leaves this list.',
    ],
  },
  '/students': {
    why: 'See who studies what and which career they want, and run the questions students are asked.',
    where:
      'Adult members of T2O, MFR and MHO who chose Student as employment status. The switch, the questions and the lists live on the panels.',
    how: [
      'Questions: switch the student questions on per panel. Until then nobody is asked anything new.',
      'Student list: filter by level, field, career, country and progress, and open a member.',
      'Answers under Other: add what members wrote to the list, merge it, or leave it out.',
      'In Supply360 pick the audience Students and filter by the same answers.',
    ],
  },
  '/teens/surveys': {
    why: 'Nothing reaches a teen before you read and approve the survey.',
    where:
      'Teens of 13 to 17 with an active permission on T2O, MFR and MHO, and the surveys Supply360 picked them for.',
    how: [
      'Open the survey in Supply360, check it, then press Approve and tick that it asks nothing about health.',
      'The survey shows on the teen’s own Surveys page, and the parent gets the mail. Reminders go to the parent too.',
      'Stop it takes an approved survey back at any time. A parent can stop surveys for their teen with the link in the mail.',
    ],
  },
  '/teens/registrations': {
    why: 'Follow every Teen Panel registration and unblock stuck ones.',
    where: 'The panel’s registration pipeline. Only the transitions the panel allows are offered.',
    how: [
      'Filter by status.',
      'Approve a manual review, cancel, or renew an expired guardian invitation, with a reason.',
    ],
  },
  '/data-requests': {
    why: 'Handle members’ requests to delete, deactivate, hold or reactivate their account, without opening the panel.',
    where:
      'Requests members file on My Account in T2O, MFR and MHO. Carry out changes the account on that panel.',
    how: [
      'Press Carry out and pick Hold, Deactivate (30, 60 or 90 days), Delete (30- or 60-day window) or Reactivate.',
      'The member is signed out at once. A deactivation ends by itself; Reactivate now ends it early.',
      'A delete can be restored for 30 days. After the window a second admin presses Delete for good.',
    ],
  },
  '/tickets': {
    why: 'Answer member questions for the brand picked at the top.',
    where: 'The panel’s support desk. Replies show in the member’s Support page; internal notes never do.',
    how: ['Open a ticket.', 'Reply, add an internal note, or change its status.'],
  },
  '/messages': {
    why: 'Post a message to members’ bell and Messages page.',
    where: 'The panel. Messages are never e-mailed. Teens get only messages aimed at the teen segment.',
    how: [
      'Pick a style: Normal, or New Year, Festival or Thank you for a festive card with light confetti when the member opens it. The preview shows it.',
      'Pick a segment (or a saved audience when sending), write, and save the draft.',
      'Count the recipients, give a reason and send. Withdraw takes a sent message out of every inbox.',
    ],
  },
  '/help-centre': {
    why: 'Add questions and answers to the member Help centre.',
    where:
      'The panel’s Help centre, next to the built-in guides. Teen-visible entries may not mention money.',
    how: ['Add or edit an entry as a draft.', 'Publish when ready.'],
  },
  '/auto-support': {
    why: 'Member tickets from all three panels in one place. Rules answer most of them in seconds from the member’s own data, with no AI; the rest wait here for a person.',
    where:
      'MADP’s support tables. Panels send tickets with a signed call and read the replies back for their My Tickets page. Member e-mails are stored encrypted and shown masked. DEMO tickets carry a DEMO badge and never count in live numbers.',
    how: [
      'Start with the “Needs a person” tile, then “Reply overdue”.',
      'Open a ticket: “Why the engine did this” shows each rule and the first condition that was not true.',
      'Take over to stop automation on that ticket at once, then reply. Hand back with a reason when the rules can continue.',
      'In approval mode, drafts wait at the top of the ticket: approve, edit and send, or discard.',
    ],
  },
  '/auto-support/control': {
    why: 'Stop or pause automatic answers quickly: for everything, one panel, or one topic. Turn on approval mode or an incident message.',
    where:
      'MADP’s automation switches. Changes reach every server within seconds; tickets already being answered re-check the switches before posting.',
    how: [
      'Write a reason first; every change is kept with who made it and why.',
      'Use a timed pause (1 to 24 h) for short outages: it turns itself back on.',
      'Approval mode makes the engine write drafts that an agent sends.',
      'Global and panel switches, approval and incident messages need a Super Admin; topic switches can be changed by a Support Lead.',
    ],
  },
  '/auto-support/bank': {
    why: 'Teach the matcher which words mean which topic, fix common spellings, and list words that must always reach a person.',
    where: 'MADP’s intent bank. Used for every new ticket on the panels each intent is scoped to.',
    how: [
      'Try a message in the test box first.',
      'Add keywords with a weight (a clear match needs 6 points and a 2-point lead).',
      'Add synonyms for spellings members use.',
      'Removing a sensitive word needs a Super Admin and a reason.',
    ],
  },
  '/auto-support/rules': {
    why: 'Decide, for each topic, what reply and which automatic fix a member gets, based on their own account data.',
    where:
      'MADP’s rule table. The member data comes from each panel’s status API (Panel API Contract 1.6, admin.support.status).',
    how: [
      'Pick a topic; rules run top to bottom and the first that fits wins.',
      'Edit conditions, the action and the reply template, then save as a new version.',
      'Use Versions to restore an earlier one in one click.',
      'Run the dry run with changed member data to check the result.',
    ],
  },
  '/auto-support/templates': {
    why: 'Write the replies members read, warm and clear, with two or more versions of each.',
    where:
      'MADP’s template table, per panel and language. Placeholders are filled from the member data; a reply with an empty value is never sent.',
    how: [
      'Pick a panel and a template.',
      'Click a field to insert it.',
      'Preview with the sample member, then save.',
      'Hindi versions should be written by a native writer.',
    ],
  },
  '/auto-support/faq': {
    why: 'Answer common questions on the panel’s Help page, before the member raises a ticket.',
    where: 'MADP’s FAQ table; panels search it through the signed ticket API.',
    how: [
      'Pick the panel and add or edit an article.',
      'Add search words members use.',
      'Watch views and “helped” counts to see what works.',
    ],
  },
  '/auto-support/limits': {
    why: 'Caps that keep automatic fixes safe: how often, how much and how much in a day.',
    where:
      'MADP’s limits table, checked before every automatic credit or resend. Every action is logged with an idempotency key.',
    how: [
      'Super Admin only: change a cap with a reason.',
      'Any change clears the finance sign-off; record it again once finance agrees.',
    ],
  },
  '/auto-support/reports': {
    why: 'See whether automation is working: the share solved with no person, reply speed, reopen and no-topic rates, per topic and per week.',
    where:
      'MADP’s support tables. Live and DEMO are counted apart. A ticket counts as automatic only if no person touched it and it was not reopened.',
    how: [
      'Pick the dates and panel.',
      'Look at topics with a high “No” rate first.',
      'In Unmatched review, add the missing words to a topic.',
    ],
  },
  '/auto-support/import': {
    why: 'Load the content packs (intents, keywords, rules, templates, FAQ) from CSV, and check the bank is ready before launch.',
    where:
      'MADP’s support bank. A file is saved only when every row is valid; rules and templates get a version each.',
    how: [
      'Pick the file type, paste or choose the CSV and run the dry run.',
      'Fix the rows with errors, then save.',
      'Run the replay test with real member questions: aim for 90% or more.',
    ],
  },
  '/auto-support/settings': {
    why: 'Reply times, working hours, each panel’s signature and links, e-mail, and the keys panels use to send tickets.',
    where: 'MADP’s support settings. Passwords and keys are stored encrypted and never shown again.',
    how: [
      'Write a reason, change the values and save.',
      'E-mail to members stays off until a Super Admin saves the SMTP details and ticks “Send e-mail to members”.',
      'Make a key for each panel and give it to the panel’s developer for the server .env.',
      'Approve or reject agents’ suggestions.',
    ],
  },
  '/content': {
    why: 'Edit the brand’s privacy, terms, cookie and other site pages.',
    where:
      'The panel’s site. Until a page is published, the site shows its built-in text. Legal pages need a second admin.',
    how: ['Open a page and edit the draft.', 'Publish (or ask a second admin for a legal page).'],
  },
  '/site-videos': {
    why: 'Choose the YouTube video behind the “Watch our videos” button and the video band on each page of the brand’s website, and its channel link.',
    where:
      'Saved on the panel as the site page “site-videos”; the website reads it when a page opens. A page with no link plays the video built into the website.',
    how: [
      'Paste a YouTube link next to the page (Home is first).',
      'Leave it as it is to keep today’s video, or press “Website’s video” to go back to it.',
      'Press Save: the site shows it on the next page load, no deploy needed.',
    ],
  },
  '/questions': {
    why: 'See every question from every panel by segment and profile, and add or change profile questions.',
    where:
      'MADP’s question registry, filled by sync. Edits go to each panel’s question bank through its admin API; nothing is merged across panels without an approved mapping.',
    how: [
      'Search by text or panel, or open a segment and a profile.',
      'Press Edit on a question, or Add a question.',
      'Tick the panels and segments, pick the kind of question, its answers, its rules and what it depends on, then save.',
    ],
  },
  '/mappings': {
    why: 'Link each panel’s question to one MADP attribute, so answers can be compared across panels.',
    where: 'MADP. Suggestions only; a person confirms every mapping.',
    how: ['Review a suggestion.', 'Approve, reject or ask for more information.'],
  },
  '/freshness': {
    why: 'See how complete and recent profiles are, and who is due for a check.',
    where: 'MADP’s copy of each panel’s answers. Counts only, panel by panel.',
    how: ['Pick a panel.', 'Read the least-answered questions and the members due for their 6-month check.'],
  },
  '/verification': {
    why: 'See e-mail, phone and quality checks, and record independent verification.',
    where: 'What each panel reports plus MADP’s own checks. One admin records, another decides.',
    how: ['Read the checks per panel.', 'Record evidence or decide someone else’s.'],
  },
  '/connectors': {
    why: 'Check that each panel’s sync is healthy and see what it brought in.',
    where:
      'MADP’s connectors. A panel runs on DEMO data until live sync is approved and its connection is set.',
    how: ['Read each panel’s mode and health.', 'Run an import or sync and open its reconciliation.'],
  },
  '/panels': {
    why: 'Add, edit, archive, restore or delete the panels (brands) MADP serves.',
    where: 'MADP’s panel list. T2O, MFR and MHO are built in and can’t be archived or deleted.',
    how: [
      'Add a panel and choose whether it runs on the shared backend or is another network on other software.',
      'Then set its connection on Panel connections (and, for a network, send data on Networks).',
      'Archive stops sync and hides it; Restore brings it back. Delete works only while it holds no data.',
    ],
  },
  '/networks': {
    why: 'Bring in a panel network that runs on other software, without a developer.',
    where:
      'An encrypted inbox per network in MADP. The normal sync reads it, with matching, consent and audit.',
    how: [
      'Approve live sync for the network on Panel connections.',
      'Upload a CSV or Excel file: check it first, then import. Or make a push key for the network’s system.',
      'Add an Audience segments rule for each of its category values.',
    ],
  },
  '/panel-connections': {
    why: 'Tell MADP how to reach each panel, and approve live sync, without server settings.',
    where:
      'MADP. Tokens are stored encrypted and never shown again. A second Super Admin approves changes when one exists.',
    how: [
      'Edit a panel’s addresses and tokens, then Test connection.',
      'Check contract: the panel tells MADP its API contract version and what it offers. MADP then calls only that.',
      'Run conformance: a read-only test of the panel against the contract. Member data is only read once live sync is on.',
      'Turn on live sync when the owner approves reading real member data.',
    ],
  },
  '/communications': {
    why: 'Prepare templates and campaigns for each panel’s own brand.',
    where: 'MADP. A second person approves every version. Runs are dry runs; nothing is sent.',
    how: [
      'Create a template, then a campaign.',
      'Run it as a dry run to see who would get it and why others would not.',
    ],
  },
  '/communications/mailers': {
    why: 'Browse the panels’ own e-mail templates from the mailer packs.',
    where: 'The imported mailer packs. Nothing is sent from this screen.',
    how: ['Filter by panel or kind.', 'Open a template to preview it with sample values.'],
  },
  '/communications/reminders': {
    why: 'Bring members back to finish what they started: set a password, accept the terms, fill in the profile, take waiting surveys, redeem points or keep a streak. You only set the days; the system does the rest.',
    where:
      'The panel of the brand picked at the top checks every member with plain rules (no AI) and sends one reminder at a time on the dashboard, e-mail, and WhatsApp, SMS or push when the member chose them.',
    how: [
      'Turn a reminder on and set every how many days and at most how many times.',
      'Press Preview to see how many members would get each one today. Nothing is sent.',
      'Add a WhatsApp or SMS provider under Message channels if you want those too.',
      'Sending starts only when a Super Admin turns on "Auto reminder e-mails" on Switches.',
    ],
  },
  '/communications/automations': {
    why: 'Set up lifecycle rules such as win-back, onboarding and birthdays.',
    where:
      'MADP. A second person approves every version. Dry runs send nothing; an automation sends only when its own Live switch and the brand and master switches in Sending control are on.',
    how: [
      'Create a rule for one panel.',
      'Have it approved, then run it dry to check who it reaches.',
      'Turn its Live switch on when you are ready; untick a step to skip it.',
    ],
  },
  '/communications/sending': {
    why: 'Decide yourself, at any time, whether MADP e-mails real members, and send a mail by hand.',
    where:
      'MADP, through the SMTP server in Support settings. Nothing reaches a member unless the master switch, the brand switch and (for an automation) its own switch are on. All start off.',
    how: [
      'Add your own address to the test list and send yourself a test mail.',
      'Turn on the master switch and one brand. Set its daily limit.',
      'Switch on the automations you want on Lifecycle automations, or send one campaign with Send now.',
      'Stop all turns everything off and cancels waiting mails at once.',
    ],
  },
  '/participation': {
    why: 'See every survey each member started or finished on T2O, MFR and MHO, with the result and the points it earned.',
    where:
      'A read-only copy of each panel’s survey responses, refreshed on every sync. Panels are shown side by side, never added together.',
    how: [
      'Pick a panel or a result (Complete, Terminate…) to narrow the list.',
      'Type part of a survey name to find who took it.',
      'Click a member to open their 360° profile with their engagement score and full history.',
    ],
  },
  '/loyalty': {
    why: 'See each panel’s reward wallets and approve survey completes for payment.',
    where:
      'A read-only mirror of the panels’ wallets. Panels are never added together; nothing here changes a wallet.',
    how: ['Pick a panel.', 'Record client approval of completes that are pending.'],
  },
  '/supply360': {
    why: 'See which Supply360 surveys went to which members, and manage the clients that connect Supply360.',
    where:
      'MADP. Supply360 gets counts and pseudonymous references only, never names, answers or health data.',
    how: [
      'Switch live sync on for T2O, MFR and MHO in Panel connections first: a client keeps the data mode it was created with.',
      'Create a client with the three panels ticked, then copy the MADP address, client id and secret.',
      'In Supply360 open Integrations → MADP, add a LIVE connection, paste the three values and press Check.',
      'For survey mails press Set up invites under Survey invites set-up and paste the Delivery reports URL from Supply360.',
      'Then turn on Supply360 survey invites, the master switch and the brand in Sending control.',
      'Open a project to see its members one by one.',
      'Rotate by creating a new client and revoking the old one.',
    ],
  },
  '/supply360/projects': {
    why: 'See who a Supply360 survey went to, who opened and completed it, and who did not get it and why.',
    where:
      'MADP’s own record of mails and the clicks and results Supply360 reports back. Supply360 never sees names or addresses.',
    how: [
      'Only watch here: Supply360 decides who gets the survey, its name and its points. The mail and the card on the Surveys page follow by themselves.',
      'When the client approves a complete in Supply360, the points are added by themselves. Points waiting shows who is not approved yet.',
      'Click a status to see only those members, or pick a panel.',
      'Not sent shows the reason next to each member, such as no consent or the weekly limit.',
      'Click a name to open the member’s 360° profile.',
      'Opened means the member opened the survey link. Opening only the e-mail is not tracked.',
    ],
  },
  '/consent': {
    why: 'See consent as each panel reports it, and members’ channel opt-outs.',
    where: 'MADP’s consent records with full history. MADP never grants consent itself.',
    how: ['Filter by panel and purpose.', 'Open a person’s history for the evidence.'],
  },
  '/privacy': {
    why: 'Handle access, correction, deletion and restriction requests on time.',
    where:
      'MADP, with a trail nobody can edit. The person who logs a request never verifies or carries it out.',
    how: ['Log the request.', 'Verify it (another admin), then carry it out before the due date.'],
  },
  '/audit': {
    why: 'Check who did what, and prove nothing was changed afterwards.',
    where: 'MADP’s append-only, hash-chained audit log. Personal data in values is masked.',
    how: [
      'Filter by action, actor or date.',
      'Run the chain check to confirm no entry was changed or removed.',
    ],
  },
  '/admins': {
    why: 'The old address of the Users screen. It takes you there.',
    where: 'MADP’s own accounts and roles.',
    how: ['Use Users in the menu.'],
  },
  '/users': {
    why: 'Decide who can use MADP, which sections and panels each person sees, and what they may do there.',
    where:
      'MADP’s own accounts and roles, never panel members. You can only give what you hold yourself, and nobody can change the Primary Super Admin.',
    how: [
      'Add user: name, e-mail, role and panels. They get an e-mail with a link to set their own password; it works once, for 48 hours.',
      'Keep what the role gives, or choose for this person: hide, lock or open each section and tick what they may do.',
      'Suspend stops sign-in until you restore it. Delete removes the account for good; the audit log keeps what they did.',
      'Reset password: gives a new one-time password, unlocks the account and signs it out. Tick two-factor for a lost phone.',
    ],
  },
  '/sessions': {
    why: 'You decide how long people stay signed in to the console and how long each panel’s integration token lasts, not a developer.',
    where:
      'MADP’s own sign-in sessions, and the tokens MADP uses to read T2O, MFR and MHO. Only a Super Admin of every brand can change them.',
    how: [
      'Pick the idle time and the longest sign-in, or Never, give a reason and save. It applies to people signed in now too.',
      'See who is signed in and sign out one person or everyone else.',
      'Every change is kept in the audit log with its reason.',
    ],
  },
  '/account': {
    why: 'Change your own password, for example after a Super Admin gave you a one-time password.',
    where: 'Your MADP staff account. It is separate from every panel member account.',
    how: [
      'Enter your current password and the new one twice (at least 12 characters).',
      'Your other sessions are signed out. Forgot it? Ask a Super Admin to reset it on the Users screen.',
    ],
  },
  '/brands': {
    why: 'Set each brand’s name, hostnames, sender and money settings.',
    where: 'MADP’s brand settings. Money settings are Super Admin only and need a reason.',
    how: ['Open a brand.', 'Change a setting and save with a reason.'],
  },
  '/switches': {
    why: 'Turn money, legal and e-mail features on or off per brand, segment or country.',
    where: 'MADP; the panel checks a switch when it acts, so a change applies within ten seconds.',
    how: [
      'Pick a feature.',
      'Set it for the brand, a segment or a country, with a reason. The kill switch beats every rule.',
    ],
  },
};

/** The entry for a path: the exact menu path, else the longest menu path it starts with. */
export function helpFor(path: string): { key: string; help: ScreenHelp } | null {
  if (SCREEN_HELP[path]) return { key: path, help: SCREEN_HELP[path] };
  const key = Object.keys(SCREEN_HELP)
    .filter((k) => k !== '/' && path.startsWith(`${k}/`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? { key, help: SCREEN_HELP[key]! } : null;
}
