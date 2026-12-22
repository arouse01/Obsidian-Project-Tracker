import {
	App,
	Events,
	TFile
} from 'obsidian';
import { MyProjectManager } from '@/projects/projectManager';
import {
	ProjectInfo,
	RawTimeSession,
	TimeSummaryStore,
	PeriodicTimeSummary,
	SessionData,
	DateKey,
	SummarySession,
	// TimePeriod,
	// TimeTarget,
	WeeklyTimePlans,
	WeeklyAllocation,
	NotificationRecord,
	NotificationType,
	CreateAllocRequest,
	MonthlyTimePlans,
	ModalContext,
	TimeModalOutput,
	// SessionAction,
    SessionContext,
    TimeModalInputContext,
	// CreateModalRequest
} from '@/utils/types';
import {
	getDateKey,
	dateKeyToDate,
	formatDate
} from '@/utils/utils'
import { ROUNDING_TYPES } from '@/utils/constants';
import { IssueTrackerSettings } from '@/settings/settings';
import ProjectTrackerPlugin from '@/main';
import { TimeModal } from './timeModal';
import { GenericModal } from '../utils/genericModal';
// import { SummaryGroup } from '@/utils/tableFunctions';

/**
 * Manager class for time tracking
 */

export class TimeTracker extends Events {
	weeklyTimePlans!: WeeklyTimePlans;
	currWeekAllocations!: WeeklyAllocation;
	monthlyTimePlans!: MonthlyTimePlans;
	private refreshInterval: number | undefined = undefined;

	activeSessionMap: Map<string, SessionData> = new Map();

	constructor(
		private app: App,
		private plugin: ProjectTrackerPlugin,
		private projectManager: MyProjectManager,
		private settings: IssueTrackerSettings,
		// private getTimeLogPath: () => string,
		// private getTimePlanPath: () => string,
		// private getNotificationLogPath: () => string
	) {
		super();
		// console.log("refreshAllocations from timeTracker constructor")
		// void this.refreshAllocations()
		this.refreshInterval = window.setInterval(() => {
			void this.checkTimeLimits();
		}, 60000);

		void this.updateActiveSessions();

	}

	openTimeAllocLogFolder() {
		const filePath = this.plugin.getDataFilePath("timeAllocations")
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) {
			return
		}
		void this.plugin.openInExplorer(file)

	}

	openTimeLogFolder() {
		const filePath = this.plugin.getDataFilePath("timeLog")
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!(file instanceof TFile)) {
			return
		}
		void this.plugin.openInExplorer(file)

	}

	stopMonitoring(): void {
		if (this.refreshInterval !== undefined) {
			window.clearInterval(this.refreshInterval);
			this.refreshInterval = undefined;
		}
	}

	async refreshAllocations(): Promise<void> {
		const thisWeek = getDateKey(undefined, "week")
		this.weeklyTimePlans = await this._loadWeeklyTimePlans()
		// console.log(this.weeklyTimePlans)
		this.currWeekAllocations = this.getWeeklyAllocations(thisWeek)
		this.monthlyTimePlans = await this.getMonthlyTargets()

	}

	
	private async _loadWeeklyTimePlans(): Promise<WeeklyTimePlans> {
		const path = this.plugin.getDataFilePath("timeAllocations")
		// console.log(JSON.stringify(path))
		const file = this.app.vault.getAbstractFileByPath(path);
		// console.log(file)

		if (!(file instanceof TFile)) {
			return {};
		}

		const json = await this.app.vault.read(file);
		if (json.trim() === "") {
			return {};
		}

		try {
			return JSON.parse(json) as WeeklyTimePlans;
		} catch (error) {
			console.error("Failed to parse weekly time plans: ", error);
			return {};
		}

	}

	private async _saveWeeklyTimePlans(plans: WeeklyTimePlans): Promise<void> {
		const planPath = this.plugin.getDataFilePath("timeAllocations");
		const file = this.app.vault.getAbstractFileByPath(planPath);

		const timeData = JSON.stringify(plans)

		if (file && (file instanceof TFile)) {
			// timeLog file exists, write to it
			await this.app.vault.modify(file, timeData);
		} else {
			await this.app.vault.create(planPath, timeData);
		}

		this.trigger("time-allocations-updated");  // trigger an update of displays related to time tracking
		await this.validatePeriodNotifications(getDateKey(undefined, "week"))
		await this.validatePeriodNotifications(getDateKey(undefined, "month"))


	}

	async getMonthlyTargets (): Promise<MonthlyTimePlans> {
		// Get targets for projects with monthly goals
		const projects = this.projectManager.getActiveProjects()
		const monthlyTargets: MonthlyTimePlans = {}
		for (const project of projects) {			
			// check project-specific times
			const timePeriod = project.targetHours?.period
			const standingTarget = project.targetHours?.hours ?? 0
			if (timePeriod === "month") {
				if (standingTarget > 0) {
					
					monthlyTargets[project.file.path] = standingTarget

				}
			}
		}
		return monthlyTargets;
	}

	async updateWeeklyAllocation (
		project: ProjectInfo | string,
		target: number
	): Promise<void> {
		const thisWeek = getDateKey(undefined, "week");
		let projectPath: string
		if (typeof project === "string") {
			projectPath = project
		} else {
			projectPath = project.file.path;
		}

		if (this.weeklyTimePlans[thisWeek] === undefined) {
			this.weeklyTimePlans[thisWeek] = {}
		}
		
		this.weeklyTimePlans[thisWeek][projectPath] = target

		this.currWeekAllocations = this.getWeeklyAllocations(thisWeek)

		await this._saveWeeklyTimePlans(this.weeklyTimePlans);
	}


	getWeeklyAllocations(weekStarting: DateKey): WeeklyAllocation {
		const allocation = this.weeklyTimePlans[weekStarting]
		return allocation ?? {}
		
	}

	async setWeeklyAllocations(request: CreateAllocRequest): Promise<void> {
		const dateKey = request.dateKey;
		const allocations = request.allocations

		if (this.weeklyTimePlans[dateKey] === undefined) {
			this.weeklyTimePlans[dateKey] = {}
		}

		for (const projPath in allocations) {
			this.weeklyTimePlans[dateKey][projPath] = allocations[projPath] ?? 0
		}
		this.currWeekAllocations = this.getWeeklyAllocations(dateKey)

		await this._saveWeeklyTimePlans(this.weeklyTimePlans);
	}

	private _parseSessionfromRaw(data: RawTimeSession): SessionData {
		const startTS = new Date(data.start);
		const endTS = data.end ? new Date(data.end) : null;

		return {
			id: data.id,
			projectPath: data.projectPath,
			start: startTS,
			end: endTS,
			active: endTS === null,
			note: data.note
		}
	}

	private _sessionDataToRaw(data: SessionData): RawTimeSession {
		const startString = data.start.toISOString();
		const endString = data.end ? data.end.toISOString() : null;

		return {
			id: data.id,
			projectPath: data.projectPath,
			start: startString,
			end: endString,
			note: data.note
		}
	}

	private async _loadSessions(): Promise<SessionData[]> {
		const path = this.plugin.getDataFilePath("timeLog")
		// console.log(JSON.stringify(path))
		const file = this.app.vault.getAbstractFileByPath(path);

		if (!(file instanceof TFile)) {
			return [];
		}

		const json = await this.app.vault.read(file);

		const rawSessions = JSON.parse(json) as RawTimeSession[];

		const sessions = rawSessions.map(rawSession => this._parseSessionfromRaw(rawSession))

		return sessions;
	}

	

	private async _saveSessions(
		sessions: SessionData[]
	): Promise<void> {
		const path = this.plugin.getDataFilePath("timeLog");
		const file = this.app.vault.getAbstractFileByPath(path);
		//console.log(file);
		const rawSessions = sessions.map(formattedSession => this._sessionDataToRaw(formattedSession))
		const timeData = JSON.stringify(rawSessions)

		if (file && (file instanceof TFile)) {
			// timeLog file exists, write to it
			await this.app.vault.modify(file, timeData);
		} else {
			await this.app.vault.create(path, timeData);
		}

		this.trigger("time-tracker-updated");  // trigger an update of displays related to time tracking
		await this.validatePeriodNotifications(getDateKey(undefined, "week"))
		await this.validatePeriodNotifications(getDateKey(undefined, "month"))
		await this.updateActiveSessions();
	}

	private _getSummarySessionsInRange(
		sessions: SessionData[],
		rangeStart: Date,
		rangeEnd: Date,
		minDuration: number = 2 * 60 * 1000
	): SummarySession[] {
		// filters whole session array to just those that overlap
		// for active sessions, get the endDate placeholder once at the beginning rather than risk different end timestamps as the function processes the data
		const now = new Date();

		const roundingType = this.settings.timeRoundingType
		const roundingMinutes = this.settings.timeRoundingMinutes

		return sessions.flatMap(session => {
			const rawEnd = session.end ?? now;

			// minimum duration test but using original timestamps, not rounded ones
			const duration = rawEnd.getTime() - session.start.getTime()
			if (!session.active && duration < minDuration) {
				return [];
			}

			
			// const endNearest = session.end ? 15 : 1;  // for sessions still running, set end time to now rounded to nearest whole minute
			const [startTime, endTime] = this.roundSessionTimes(
				session.start,
				rawEnd,
				session.end !== null,
				roundingType,
				roundingMinutes
			);

			if (
				startTime >= rangeEnd ||
				endTime <= rangeStart
			) {
				return [];
			};

			return [{
				session,
				startTime,
				endTime
			}]
		})
		
	}

	private _findActiveSessions(
		sessions: SessionData[]
	): SessionData[] {
		return sessions.filter(s => s.active)  // return any sessions with an end of null, meaning they're open
	}

	private _stopSessions(
		sessions: SessionData[],
		stopTime: Date,
		projectPath: string | undefined = undefined,
		note?: string
	): SessionData[] {
		// if projectPath is null, then stop all running projects, otherwise just stop the ones for the specified project
		let changed = false;

		const updatedSessions = sessions.map(session => {

			const projMatch =
				projectPath === undefined ||
				session.projectPath === projectPath;

			if (projMatch && session.end === null) {
				changed = true;
				return {
					...session,
					end: stopTime,
					active: false,
					note: note ?? session.note
				};
			}

			return session;

		});

		return changed ? updatedSessions : sessions;
	}

	async updateActiveSessions (): Promise<void> {
		const activeSessions = await this.getActiveSessions();
		this.activeSessionMap = new Map(
			activeSessions.map(session => [session.projectPath, session])
		);
	}

	sessionHandler (
		context: SessionContext
	) {

		let options: TimeModalInputContext
		// let projectPath: string | string[];
		switch (context.mode) {
			case "stopAll": {
				const projectPath = context.sessions.map(project => project.projectPath)
				const projectName = this.projectManager.getProjectNameByPath(projectPath)
				options = {
					mode: context.mode,
					sessions: context.sessions,
					projectNames: projectName
				}
				break
			}
			case "add":
			case "start": {
				const projectPath = context.projectPath;
				const projectName = this.projectManager.getProjectNameByPath(projectPath)
				options = {
					mode: context.mode,
					projectPath: context.projectPath,
					projectName: projectName
				}
				break;
			}
			case "stop":
			case "edit": {
				const projectPath = context.session.projectPath
				const projectName = this.projectManager.getProjectNameByPath(projectPath)
				options = {
					mode: context.mode,
					session: context.session,
					projectName: projectName
				}
				break
			}
				
		}
	
		new TimeModal(
			this.app,
			options,
			async data => await this.handleTimeModalOutput(data)
		).open();

		
	}


	async handleTimeModalOutput (
		data: TimeModalOutput,
		// project?: ProjectInfo
	) {
		const mode = data.mode;

		switch (mode) {
			case 'start': {
				const project = this.projectManager.getProjectInfoByPath(data.projectPath)!
				await this.startProjectSession(
					project,
					data.timestampStart,
					undefined,
					data.noteText
				);
				break;
			}
			case 'stop': {
				const project = this.projectManager.getProjectInfoByPath(data.projectPath)!
				await this.stopSessions(
					data.timestampStop,
					project,
					data.noteText
				)
				break
			}
			case 'stopAll': { 
				await this.stopSessions(
					data.timestampStop,
					undefined,
					data.noteText);
				break
			}
			case 'add': {
				const project = this.projectManager.getProjectInfoByPath(data.projectPath)!
				await this.addCompleteSession(
					project,
					data.timestampStart,
					data.timestampStop,
					data.noteText
				);
				break
			}
			case 'edit': {
				await this.saveEditedSession(
					data.id,
					data.timestampStart,
					data.timestampStop,
					data.noteText
				);
				break
			}
		}

		this.trigger("time-tracker-updated");  // trigger an update of displays related to time tracking
	}

	private _getCurrentWeekDates(
		currentDate: Date
	): Set<DateKey> {
		const start = new Date(currentDate);
		start.setHours(0, 0, 0, 0)  // clear time
		start.setDate(start.getDate() - start.getDay()) // set start date to beginning of week (Sunday)


		const week = new Set<DateKey>();

		for (let i = 0; i < 7; i++) {
			const date = new Date(start);
			date.setDate(start.getDate() + i);
			week.add(getDateKey(date));
		}
		return week
	}

	async getProjectSessions (projectPath?: string): Promise<SessionData[]> {
		const sessions = await this._loadSessions();
		return sessions.filter(session => session.projectPath === projectPath) 
	}

	sessionFilterDateRange (
		sessions: SessionData[],
		rangeStart: Date | undefined,
		rangeEnd: Date | undefined
	): SessionData[] {

		if (!rangeStart && !rangeEnd) {
			// no filter applied, just return the original found set
			return sessions;
		}

		const now = new Date();
		const effectiveStart = rangeStart ?? new Date(0);
		const effectiveEnd = rangeEnd ?? now;
		
		return sessions.filter(session => {

			const sessionEnd = session.end ?? now;

			return (
				session.start < effectiveEnd &&
				sessionEnd > effectiveStart
			)
		}
		
		)
	}

	async getActiveSessions(): Promise<SessionData[]> {
		const sessions = await this._loadSessions();
		return this._findActiveSessions(sessions)

	}

	async getActiveProjectSession(projectPath: string): Promise<SessionData | undefined> {
		// returns true if project has session that is active
		const sessions = await this._loadSessions();
		const activeSessions = this._findActiveSessions(sessions)

		return activeSessions.find(session => session.projectPath === projectPath)

	}

	async startProjectSession(
		project: ProjectInfo,
		timestamp: Date = new Date(),
		additive: boolean = true,
		note?: string
	): Promise<void> {
		/*
		- Get current timestamp
		- Check if there's an open project
			- if so, close it first with timestamp
		- Add entry to json file with project and timestamp
		*/
		
		// const startTS = timestamp.toISOString();
		let sessions = await this._loadSessions();
		const activeSessions = this._findActiveSessions(sessions);
		if (!additive && activeSessions.length > 0) {
			// if additive is false, it means we want to close all active sessions before starting a new one
			sessions = this._stopSessions(sessions, timestamp);
		}
		sessions.push({
			id: crypto.randomUUID(),
			projectPath: project.file.path,
			start: timestamp,
			end: null,
			active: true,
			note: note
		});

		await this._saveSessions(sessions);
		await this.updateActiveSessions();
	}

	async stopSessions(
		timestamp: Date = new Date(),
		project?: ProjectInfo,
		note?: string
	): Promise<void> {
		/*
		- Get current timestamp
		- Check if there's an open project
			- if so, close it first with timestamp
		- Add entry to json file with project and timestamp

		Note that it doesn't look for a specific session to close by start time or id or anything - each project can only have one open session at a time, 
		so an open session is automatically considered the correct session to close
		*/

		let sessions = await this._loadSessions();
		const activeSessions = this._findActiveSessions(sessions);
		let targetSessions: SessionData[];
		if (project) {
			targetSessions = activeSessions.filter(
				session => session.projectPath === project.file.path
			);
		} else {
			targetSessions = activeSessions
		}
		if (targetSessions.length === 0) {
			return; // that project has no active sessions, so no need to do anything
		}

		sessions = this._stopSessions(sessions, timestamp, project?.file.path, note);


		await this._saveSessions(sessions);
		await this.updateActiveSessions();
	}

	async addCompleteSession(
		project: ProjectInfo,
		startTimestamp: Date,
		stopTimestamp: Date,
		note?: string
	): Promise<void> {
		/*
		- Get current timestamp
		- Check if there's an open project
			- if so, close it first with timestamp
		- Add entry to json file with project and timestamp
		*/

		let sessions = await this._loadSessions();

		sessions.push({
			id: crypto.randomUUID(),
			projectPath: project.file.path,
			start: startTimestamp,
			end: stopTimestamp,
			active: false,
			note: note
		});

		await this._saveSessions(sessions);

	}

/*	async editSession (
		session: SessionData
	): Promise<void> {
		
		new TimeModal(this.app, {
			mode: "edit",
			session: session,
			onSubmit: async (data) => {
				await this.handleTimeModalOutput(data);
				// await this.saveEditedSession(data.id, startTS, endTS, note);
			}
		}).open();
	}*/

	async saveEditedSession (
		id: string,
		startTS: Date,
		stopTS: Date | null,
		note: string | undefined
	): Promise<void> {
		/*
		Actually save changes to a session
		*/
		let sessions = await this._loadSessions();

		const index = sessions.findIndex(session => session.id === id)

		if (index === -1) {
			throw new Error(`Session with ID ${id} not found`)
		}

		// const targetSession = sessions[index]!
		sessions[index]!.note = note;
		sessions[index]!.start = startTS;
		sessions[index]!.end = stopTS;
	
		
		await this._saveSessions(sessions);

	}

	async deleteTimeSession (id: string) {
		const context: ModalContext = {
			items: [
				{
					type: "label",
					text: "Do you wish to delete this session?"
				}
			]
		}
		new GenericModal(this.app, {
			context: context,
			onSubmit: async () => {
				// onSubmit only triggered if user clicked the OK button
				await this._deleteSession(id)

			}
		}).open();
		
	}

	private async _deleteSession (
		id: string
	): Promise<void> {
		const sessions = await this._loadSessions();
		const updatedSessions = sessions.filter(session => session.id !== id);
		await this._saveSessions(updatedSessions);
	}


	// Summary functions

	async getTimeSummary(
		rangeStart: Date,
		rangeEnd: Date
	): Promise<PeriodicTimeSummary> {
		/* 
		/  Returns PeriodicTimeSummary, which is
		/		days: DateKey[];
		/		projects: Map<string, Map<DateKey, number>>;
		/		clients: Map<string, Map<DateKey, number>>
		/	days is an array of the dates in the range, and projects/clients are 
		*/
		// Get summary of time worked between start and end for all projects and clients

		const projects = this.projectManager.getProjects();

		const clientByProjectPath = new Map(
			projects.map(project => [
				project.file.path,
				project.client.replace(/^\[\[|\]\]$/g, "")
			])
		)

		// initialize the summary table
		const projectSummaries = new Map<string, Map<DateKey, number>>();
		const clientSummaries = new Map<string, Map<DateKey, number>>();
		

		const sessions = await this._loadSessions();
		const filteredSessions = this._getSummarySessionsInRange(sessions, rangeStart, rangeEnd);

		for (const { session, startTime, endTime } of filteredSessions) {

			const project = session.projectPath
			const client = clientByProjectPath.get(project);
			const dateKey = getDateKey(startTime);

			const effectiveStart = startTime > rangeStart ? startTime : rangeStart;

			const effectiveEnd = endTime < rangeEnd ? endTime : rangeEnd;

			const durationMinutes = Math.round(
				(effectiveEnd.getTime() - effectiveStart.getTime()) / (1000 * 60)
			);
			
			// project time
			let projectDays = projectSummaries.get(project);
			if (!projectDays) {
				projectDays = new Map<DateKey, number>();
				projectSummaries.set(project, projectDays)
			}

			projectDays.set(
				dateKey,
				(projectDays.get(dateKey) ?? 0) + durationMinutes
			)

			// client time
			if (client) {
				let clientDays = clientSummaries.get(client);
				if (!clientDays) {
					clientDays = new Map<DateKey, number>();
					clientSummaries.set(client, clientDays)
				}

				clientDays.set(
					dateKey,
					(clientDays.get(dateKey) ?? 0) + durationMinutes
				)
			}
			
		}

		// set days separately and completely so days without sessions don't get skipped
		const days: DateKey[] = [];
		const currentDay = new Date(rangeStart);  // redefine rangeStart as a new Date() so we don't somehow overwrite the original value because TypeScript can do things like that...
		while (currentDay < rangeEnd) {
			days.push(getDateKey(currentDay));
			currentDay.setDate(currentDay.getDate() + 1);
		}

		const totals = this._getOverallTotalsForDates(
			projectSummaries,
			days
		);

		return {
			days,
			projects: projectSummaries,
			clients: clientSummaries,
			totals
		}

	}

	async getCurrentTimeSummaries (): Promise<TimeSummaryStore> {
		/** 
		 * @remarks
		 * Gets day-by-day breakdown for current week and month in the form of a single TimeSummaryStore
		 * Week and month are calculated separately because of cases where month changes midweek
		 * Day doesn't need its own summary object because it's already in the weekly AND monthly one
		*/

		const currentDate = new Date();
		const today = new Set<DateKey>([getDateKey(currentDate)]);

		const weekStart = window.moment()
			.startOf("week")
			.toDate();
		const weekEnd = window.moment()
			.endOf("week")
			.toDate();
		const weekSummary = await this.getTimeSummary(weekStart, weekEnd);
		const thisWeekDates = this._getCurrentWeekDates(currentDate);

		const monthStart = window.moment()
			.startOf("month")
			.toDate();
		const monthEnd = window.moment()
			.endOf("month")
			.toDate();
		const monthSummary = await this.getTimeSummary(monthStart, monthEnd);
		const thisMonthDates = monthSummary.days

		
		

		return {
			day: {
				project: this._getSummaryTotalsForDates(monthSummary.projects, today),
				client: this._getSummaryTotalsForDates(monthSummary.clients, today),
				total: this._getSummaryTotalsAcrossProjects(monthSummary.totals, today)
			},
			week: {
				project: this._getSummaryTotalsForDates(weekSummary.projects, thisWeekDates),
				client: this._getSummaryTotalsForDates(weekSummary.clients, thisWeekDates),
				total: this._getSummaryTotalsAcrossProjects(weekSummary.totals, thisWeekDates)
			},
			month: {
				project: this._getSummaryTotalsForDates(monthSummary.projects, thisMonthDates),
				client: this._getSummaryTotalsForDates(monthSummary.clients, thisMonthDates),
				total: this._getSummaryTotalsAcrossProjects(monthSummary.totals, thisMonthDates)
			}
		}
	}


	private _getSummaryTotalsForDates(
		entries: Map<string, Map<DateKey, number>>,
		dates: Iterable<DateKey>
	): Map<string, number> {
		const totals = new Map<string, number>();

		for (const [key, dailyTotals] of entries) {
			let total = 0;

			for (const date of dates) {
				total += dailyTotals.get(date) ?? 0;
			}

			if (total > 0) {
				totals.set(key, total);
			}
		}

		return totals;

	}

	private _getOverallTotalsForDates(
		entries: Map<string, Map<DateKey, number>>,
		dates: Iterable<DateKey>
	): Map<DateKey, number> {
		// sum across projects
		const totals = new Map<string, number>();

		for (const date of dates) {
			let total = 0;

			for (const dailyTotals of entries.values()) {
				total += dailyTotals.get(date) ?? 0;
			}
			totals.set(date, total)
		}

		return totals;

	}

	private _getSummaryTotalsAcrossProjects(
		totals: Map<DateKey, number>,
		dates: Iterable<DateKey>
	): number {
		let total = 0;

		for (const date of dates) {
			total += totals.get(date) ?? 0;
		}
		

		return total;

	}

	async getMonthlySummary(
		summary: PeriodicTimeSummary
	): Promise<PeriodicTimeSummary> {
		const months = new Set<DateKey>();
		for (const dateKey of summary.days) {
			const date = dateKeyToDate(dateKey);

			const monthKey = getDateKey(date, "month");
			
			months.add(monthKey);
		}

		return {
			days: [...months].sort(),
			projects: await this._summarizeByMonth(summary.projects),
			clients: await this._summarizeByMonth(summary.clients),
			totals: await this._summarizeByMonthOverall(summary.projects)
		};
	}

	private async _summarizeByMonth(
		entries: Map<string, Map<DateKey, number>>
	): Promise<Map<string, Map<DateKey, number>>> {
		const result = new Map<string, Map<DateKey, number>>();

		for (const [key, dailyTotals] of entries) {
			const monthlyTotals = new Map<DateKey, number>();

			for (const [dateKey, minutes] of dailyTotals) {
				const date = dateKeyToDate(dateKey);

				const monthKey = getDateKey(date, "month");

				monthlyTotals.set(
					monthKey,
					(monthlyTotals.get(monthKey) ?? 0) + minutes
				);
			}

			result.set(key, monthlyTotals);
		}

		return result;
	}

	private async _summarizeByMonthOverall(
		entries: Map<string, Map<DateKey, number>>
	): Promise<Map<DateKey, number>> {
		const result = new Map<DateKey, number>();

		for (const [, dailyTotals] of entries) {
			// const monthlyTotals = new Map<DateKey, number>();

			for (const [dateKey, minutes] of dailyTotals) {
				const date = dateKeyToDate(dateKey);

				const monthKey = getDateKey(date, "month");

				result.set(
					monthKey,
					(result.get(monthKey) ?? 0) + minutes
				);
			}

			// result.set(key, monthlyTotals);
		}

		return result;
	}

	private roundSessionTimes(
		startTime: Date,
		endTime: Date,
		isComplete: boolean = true,
		roundingType: keyof typeof ROUNDING_TYPES,
		roundingMinutes: number = 15
	): [Date, Date] {

		if (roundingType === 'none') {
			return [startTime, endTime]
		}
		
		const roundingMs = roundingMinutes * 60 * 1000; // minutes in milliseconds
		const roundingMsEnd = isComplete ? roundingMs : 60 * 1000; // end times for incomplete sessions should just get rounded to the nearest minute

		const startMs = startTime.getTime() / roundingMs;
		const endMs = endTime.getTime() / roundingMsEnd;

		let start: number;
		let end: number;

		switch (roundingType) {
			case 'up':
				start = Math.ceil(startMs) * roundingMs;
				end = Math.ceil(endMs) * roundingMsEnd;
				break;
			case 'down':
				start = Math.floor(startMs) * roundingMs;
				end = Math.floor(endMs) * roundingMsEnd;
				break;
			case 'near':
				start = Math.round(startMs) * roundingMs;
				end = Math.round(endMs) * roundingMsEnd;
				break
			case 'out':
				start = Math.floor(startMs) * roundingMs;
				end = Math.ceil(endMs) * roundingMsEnd;
				break
		}

	return [new Date(start), new Date(end)]
		
	}

	async checkTimeLimits() {
		this.plugin.updateStatusText("Checking project time limits...", 3)
		const thisWeek = getDateKey(undefined, "week")
		const thisMonth = getDateKey(undefined, "month")

		this.currWeekAllocations = this.getWeeklyAllocations(thisWeek)

		const timeSummaries = await this.getCurrentTimeSummaries()
		const notifications = await this._loadNotificationLog()
		
		if (this.settings.allowNotifications) {
			
			const projects = this.projectManager.getActiveProjects()
			for (const project of projects) {
				// start with allocated times, and only check projects that have allocated times
				const allocatedTarget = this.currWeekAllocations[project.file.path] ?? 0
				if (allocatedTarget > 0) {
					const timePeriod = "allocated"
					const notifiedBool = this.hasBeenNotified(notifications, project.file.path, timePeriod, thisWeek)
					if (!notifiedBool) {
						const runningTotal = (timeSummaries.week.project.get(project.file.path) ?? 0) / 60 // timeSummaries returns in minutes

						if (runningTotal >= allocatedTarget) {
							this.createTimeNotification(project, timePeriod, thisWeek, allocatedTarget)
						}
					}
				}

				// then check project-specific times
				const timePeriod = project.targetHours?.period
				const standingTarget = project.targetHours?.hours ?? 0
				if (standingTarget > 0) {
					if (timePeriod === "month") {
					
						
						const notifiedBool = this.hasBeenNotified(notifications, project.file.path, timePeriod, thisMonth)
						if (!notifiedBool) {

							const runningTotal = (timeSummaries[timePeriod].project.get(project.file.path) ?? 0) / 60 // timeSummaries returns in minutes
							if (runningTotal >= standingTarget && standingTarget > 0) {
								this.createTimeNotification(project, timePeriod, thisMonth, standingTarget)
							}
						}
					}
				}
			}


		}
		
	}

	async validatePeriodNotifications(
		periodKey: string
	) {
		/*
		Run when allocations are updated and when sessions are ended. Double-check the actual totals and make sure that any created notifications were issued properly. 
		Otherwise remove the flags so
		*/
		const timeSummaries = await this.getCurrentTimeSummaries()

		let badList: string[] = []

		const notifications = await this._loadNotificationLog()
		const notificationSet = notifications.filter(notification => 
			// notification.type !== type &&
			notification.periodKey !== periodKey
		)
		for (const notification of notificationSet) {
			const projectPath = notification.projectPath
			const id = notification.id
			const timePeriod = notification.type === "allocated" ? "week" : notification.type
			const runningTotal = (timeSummaries[timePeriod].project.get(projectPath) ?? 0) / 60
			let target: number;
			if (notification.type === "allocated") {
				target = this.currWeekAllocations[projectPath] ?? 0
			} else {
				const project = this.projectManager.getProjectInfoByPath(projectPath)
				target = project?.targetHours?.hours ?? 0
			}
			if (runningTotal < target) {
				// there's a logged notification but time worked is less than the target, so remove the erroneous log
				badList.push(id)
				// await this.deleteTimeNotification(project.file.path, type, periodKey)
			}
		}

		if (badList.length > 0) {
			this.plugin.updateStatusText("Removing erroneous completion notification(s)...", 3)
			const updatedNotifications = notifications.filter(notification => !badList.includes(notification.id));
			await this._saveTimeNotification(updatedNotifications);
		}
		

	}

/*
	async validateProjectNotification(
		project: ProjectInfo,
		type: NotificationType,
		periodKey: string
	) {
		*//*
		Run when allocations are updated and when sessions are ended. Double-check the actual totals and make sure that any created notifications were issued properly. 
		Otherwise remove the flags so
		*//*

		const notifications = await this._loadNotificationLog()
		const notifiedBool = this.hasBeenNotified(notifications, project.file.path, type, periodKey)

		if (notifiedBool) {
			// only deal with ones that have a notification in the log
			const timeSummaries = await this.getCurrentTimeSummaries()
			const timePeriod = type === "allocated" ? "week" : type
			const runningTotal = (timeSummaries[timePeriod].project.get(project.file.path) ?? 0) / 60 // timeSummaries returns in minutes

			let target: number;

			if (type === "allocated") {
				// Check allocated times first (which can include projects that don't have a standard goal)
				target = this.currWeekAllocations[project.file.path] ?? 0
			} else {
				target = project.targetHours?.hours ?? 0
			}
			if (runningTotal < target) {
				// there's a logged notification but time worked is less than the target, so remove the erroneous log
				await this.deleteTimeNotification(project.file.path, type, periodKey)
			}
		}
	}
*/

	private createTimeNotification(
		project: ProjectInfo,
		type: NotificationType,
		periodKey: DateKey,
		target: number
	) {
		let message = ''
		if (type === "allocated") {
			message = `${project.name} has reached its allocated weekly target of ${target}h.`
		} else if (type === "week") {
			message = `${project.name} has reached its weekly target of ${target}h.`
		} else if (type === "month") {
			message = `${project.name} has reached its monthly target of ${target}h.`
		}
		new Notification(`Time met`, { body: message })
		void this.logNotification(project.file.path, type, periodKey)
	}

/*
	private async deleteTimeNotificationById(
		id: string
	) {
		const notifications = await this._loadNotificationLog();
		const updatedNotifications = notifications.filter(notification =>
			notification.id !== id
		);
		await this._saveTimeNotification(updatedNotifications);
	}

	private async deleteTimeNotification(
		projectPath: string,
		type: NotificationType,
		periodKey: string
	) {
		const notifications = await this._loadNotificationLog();
		const updatedNotifications = notifications.filter(notification =>
			notification.projectPath !== projectPath &&
			notification.type !== type &&
			notification.periodKey !== periodKey
		);
		await this._saveTimeNotification(updatedNotifications);
	}
*/
	private hasBeenNotified(
		notifications: NotificationRecord[],
		projectPath: string,
		type: NotificationType,
		periodKey: string
	): boolean {
		return notifications.some(record =>
			record.projectPath === projectPath &&
			record.type === type &&
			record.periodKey === periodKey
		)
	}

	

	async logNotification(
		projectPath: string,
		type: NotificationType,
		periodKey: string
	): Promise<void> {
		let notifications = await this._loadNotificationLog();

		notifications.push({
			id: crypto.randomUUID(),
			projectPath: projectPath,
			type: type,
			periodKey: periodKey,
			notifiedAt: formatDate(undefined, "datetime")
		});

		await this._saveTimeNotification(notifications);
	}

	
	private async _loadNotificationLog(): Promise<NotificationRecord[]> {
		const logPath = this.plugin.getDataFilePath("notifications");
		const file = this.app.vault.getAbstractFileByPath(logPath);

		if (!(file instanceof TFile)) {
			return [];
		}

		const json = await this.app.vault.read(file);
		try {
			return JSON.parse(json) as NotificationRecord[];
		} catch (error) {
			console.error("Failed to parse weekly time plans: ", error);
			return [];
		}
		
	}

	private async _saveTimeNotification(notifications: NotificationRecord[]): Promise<void> {
		const logPath = this.plugin.getDataFilePath("notifications");
		const file = this.app.vault.getAbstractFileByPath(logPath);
		//console.log(file);
		// const rawSessions = sessions.map(formattedSession => this._sessionDataToRaw(formattedSession))
		// const timeData = JSON.stringify(plans)

		//console.log(file);
		// const notifications = sessions.map(formattedSession => this._sessionDataToRaw(formattedSession))
		const notificationData = JSON.stringify(notifications)

		if (file && (file instanceof TFile)) {
			// timeLog file exists, write to it
			await this.app.vault.modify(file, notificationData);
		} else {
			await this.app.vault.create(logPath, notificationData);
		}
	}

	// getWeeklyTargetHours(
	// 	target: TimeTarget
	// ): number {
	// 	switch (target.period) {
	// 		case "day":
	// 			return target.hours * 5;
	// 		case "week": 
	// 			return target.hours;
	// 		case "month":
	// 			return target.hours
	// 	}
	// }
}


