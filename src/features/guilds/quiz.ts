import type { GuildId } from "./types";

export type HouseQuizAnswers = Record<string, string | string[]>;

export interface HouseQuizOption {
	value: string;
	guildId: GuildId;
	title: string;
	subtitle: string;
}

export interface HouseQuizQuestion {
	name: string;
	code: string;
	prompt: string;
	hint: string;
	options: readonly [HouseQuizOption, HouseQuizOption, HouseQuizOption];
}

export interface HouseQuizResult {
	winner: GuildId;
	scores: Record<GuildId, number>;
	percentages: Record<GuildId, number>;
	totalAnswered: number;
	tieBrokenByFinalQuestion: boolean;
}

const HOUSE_IDS: readonly GuildId[] = ["octagram", "chameleon", "blue_jays"];

export const HOUSE_QUIZ_QUESTIONS: readonly HouseQuizQuestion[] = [
	{
		name: "q1_project_problems",
		code: "01",
		prompt: "Your group's final project works, but the demo is next week and you spot three problems. Which one do you fix first?",
		hint: "Choose what you naturally prioritize.",
		options: [
			{
				value: "A",
				guildId: "chameleon",
				title: "Polish the Interface",
				subtitle:
					"Fix the default blue buttons and mismatched fonts to make the project look finished.",
			},
			{
				value: "B",
				guildId: "octagram",
				title: "Secure the System",
				subtitle:
					"Fix the login vulnerability that lets anyone in with a blank password.",
			},
			{
				value: "C",
				guildId: "blue_jays",
				title: "Prepare the Team",
				subtitle:
					"Rehearse the pitch and make sure everyone knows their part.",
			},
		],
	},
	{
		name: "q2_ite_showcase_booth",
		code: "02",
		prompt: "Sir Boogs asks you to take charge of one booth at the ITE showcase. Which do you pick?",
		hint: "Choose the role where you think you would shine the most.",
		options: [
			{
				value: "A",
				guildId: "chameleon",
				title: "The Exhibit Wall",
				subtitle:
					"Create posters, banners, and the overall visual identity of the booth.",
			},
			{
				value: "B",
				guildId: "blue_jays",
				title: "The Welcome Desk",
				subtitle:
					"Welcome visiting students and parents, start conversations, and draw them in.",
			},
			{
				value: "C",
				guildId: "octagram",
				title: "The Live Demo Station",
				subtitle:
					"Operate the system and confidently answer technical questions.",
			},
		],
	},
	{
		name: "q3_psits_act",
		code: "03",
		prompt: "Which PSITS activity sounds most exciting to you?",
		hint: "Think about what you'd be most motivated to make a success of.",
		options: [
			{
				value: "q3_bjs",
				guildId: "blue_jays",
				title: "Plan and Host Events",
				subtitle:
					"A org-wide event, social media campaign, or hosting a program.",
			},
			{
				value: "q3_oct",
				guildId: "octagram",
				title: "Build and Compete",
				subtitle: "A hackathon or CTF competition.",
			},
			{
				value: "q3_cha",
				guildId: "chameleon",
				title: "Design and Create",
				subtitle:
					"A design contest, poster-making, or video editing challenge.",
			},
		],
	},
	{
		name: "q4_appdev_role",
		code: "04",
		prompt: "Sir Zagh shows the class the campus portal that everyone complains about. What would you fix first?",
		hint: "What matters most when making technology better for everyone?",
		options: [
			{
				value: "A",
				guildId: "octagram",
				title: "Security and Stability",
				subtitle:
					"Fix the crashes during enrollment week and protect potentially exposed student data.",
			},
			{
				value: "B",
				guildId: "blue_jays",
				title: "Student Feedback",
				subtitle:
					"Give students a way to share feedback instead of letting complaints pile up in group chats.",
			},
			{
				value: "C",
				guildId: "chameleon",
				title: "User Experience",
				subtitle:
					"Improve the confusing layout, tiny text, and clashing colors.",
			},
		],
	},
	{
		name: "q5_term_artifact",
		code: "05",
		prompt: "Looking back at the end of the term, what makes you proudest to show?",
		hint: "The kind of finished artifact you want attached to your name.",
		options: [
			{
				value: "q5_cha",
				guildId: "chameleon",
				title: "A striking visual piece",
				subtitle:
					"A poster series, 3D scene, or UI people screenshot just to study.",
			},
			{
				value: "q5_oct",
				guildId: "octagram",
				title: "A rock-solid working build",
				subtitle:
					"A deployed app, script, or network rig that runs without a hiccup.",
			},
			{
				value: "q5_bjs",
				guildId: "blue_jays",
				title: "A broadcast that moved people",
				subtitle:
					"A feature, video, or campus dispatch everyone was still quoting a week later.",
			},
		],
	},
	{
		name: "q6_crunch_instinct",
		code: "06",
		prompt: "Ma'am Ara and Sir Jason are writing graduation notes about you. Which line would you be happiest to see?",
		hint: "Pick the kind of legacy you want to leave behind.",
		options: [
			{
				value: "A",
				guildId: "octagram",
				title: "The Problem Solver",
				subtitle:
					"Give them a bug nobody could solve, and they'll still be debugging at sunrise.",
			},
			{
				value: "B",
				guildId: "chameleon",
				title: "The Creative Mind",
				subtitle:
					"Their work looked so polished it could have come from a professional studio.",
			},
			{
				value: "C",
				guildId: "blue_jays",
				title: "The Connector",
				subtitle:
					"They knew everyone in the department, and everyone knew them.",
			},
		],
	},
];

function findSelectedOption(
	question: HouseQuizQuestion,
	answer: string | string[] | undefined,
): HouseQuizOption | undefined {
	if (typeof answer !== "string") return undefined;
	return question.options.find((option) => option.value === answer);
}

export function scoreHouseQuiz(answers: HouseQuizAnswers): HouseQuizResult {
	const scores: Record<GuildId, number> = {
		octagram: 0,
		chameleon: 0,
		blue_jays: 0,
	};

	let totalAnswered = 0;

	for (const question of HOUSE_QUIZ_QUESTIONS) {
		const matched = findSelectedOption(question, answers[question.name]);
		if (matched) {
			scores[matched.guildId] += 1;
			totalAnswered += 1;
		}
	}

	const maxScore = Math.max(
		scores.octagram,
		scores.chameleon,
		scores.blue_jays,
	);
	const tiedHouses = HOUSE_IDS.filter((id) => scores[id] === maxScore);

	let winner: GuildId = tiedHouses[0] ?? "octagram";
	let tieBrokenByFinalQuestion = false;

	if (tiedHouses.length > 1) {
		for (let i = HOUSE_QUIZ_QUESTIONS.length - 1; i >= 0; i -= 1) {
			const question = HOUSE_QUIZ_QUESTIONS[i];
			const matched = findSelectedOption(
				question,
				answers[question.name],
			);
			if (matched && tiedHouses.includes(matched.guildId)) {
				winner = matched.guildId;
				tieBrokenByFinalQuestion = true;
				break;
			}
		}
	}

	const percentages: Record<GuildId, number> = {
		octagram:
			totalAnswered > 0
				? Math.round((scores.octagram / totalAnswered) * 100)
				: 0,
		chameleon:
			totalAnswered > 0
				? Math.round((scores.chameleon / totalAnswered) * 100)
				: 0,
		blue_jays:
			totalAnswered > 0
				? Math.round((scores.blue_jays / totalAnswered) * 100)
				: 0,
	};

	return {
		winner,
		scores,
		percentages,
		totalAnswered,
		tieBrokenByFinalQuestion,
	};
}
