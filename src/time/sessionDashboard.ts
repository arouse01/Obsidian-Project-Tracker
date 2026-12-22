import {
	Component,
	// WorkspaceLeaf,
	ButtonComponent,
	Menu
} from 'obsidian';
import { MyProjectManager } from '@/projects/projectManager';
import {
	formatMinutesToDuration,
	// normalizeWikiLink,
	createStatusIcon,
	formatDate,
	// dateKeyToDate,
	// getDateKey
} from '@/utils/utils';
import {
	ProjectInfo,
	SESSION_TIME_FILTERS,
	SessionData,
	SessionStatusFilter,
	// TimeSummaryStore
} from '@/utils/types'
import { TimeTracker } from '@/time/timeTracker';
// import { TimeModal } from '@/time/timeModal';
import { TIME_DASHBOARD_VIEW_TYPE } from '@/utils/constants'
import {
	TableColumn,
	updateSortButtons,
	createTableColGroup,
	sortItems,
    // getGroupOptions,
	// GroupPosition
} from '@/utils/tableFunctions';
import {
	SESSION_COLS,
	SessionColumnField,
	// TimeSort,
	// ProjectGroup,
	// ProjectColumnField,
	SessionSort,
	// SessionGroup,
    // SessionGroupField,
} from '@/utils/tableConstants'
import { TimeSummaryTable } from '@/time/timeSummaryTable'
// import { TimeAllocModal } from './timeAllocModal';
import ProjectTrackerPlugin from '../main';

/**
 * Table interface for viewing all time entries for a specific project
 */

export class SessionDashboardView extends Component {
	private selectedProject: ProjectInfo | undefined
	private projectMap = new Map<string, string>();
	private refreshInterval: number | null = null;

	private sessionTableEl!: HTMLTableElement;

	private filterBy: SessionStatusFilter = "All";
	private filterRangeDiv!: HTMLDivElement;
	private filterDates!: HTMLInputElement[]

	// private groupButtons = new Map<SessionGroupField, ButtonComponent>();
	private filterButtons = new Map<SessionStatusFilter, ButtonComponent>();

	// private timeSummaries: TimeSummaryStore = {
	// 	day: {
	// 		project: new Map(),
	// 		client: new Map(),
	// 		total: 0
	// 	},
	// 	week: {
	// 		project: new Map(),
	// 		client: new Map(),
	// 		total: 0
	// 	},
	// 	month: {
	// 		project: new Map(),
	// 		client: new Map(),
	// 		total: 0
	// 	}
	// };
	private sortBy: SessionSort[] = [
		{ field: "startTS", dir: "desc" }
	];
	private sortButtons = new Map<SessionColumnField, ButtonComponent>();

	private groupBy: string = "primary";

	private sessionTableBodyEl!: HTMLTableSectionElement;
	private summaryTable!: TimeSummaryTable;
	// private stopAllDiv!: HTMLDivElement;

	// private activeSessionMap = new Map<string, SessionData>();

	// private dayTimeSumByPath = new Map<string, TimeSummary>

	// constructor(
	// 	private container: HTMLElement,
	// 	private todoManager: TodoManager,
	// 	private projectManager: MyProjectManager,
	// 	private projectPath?: string | undefined
	// ) {
	// 	super();
	// 	this.container = container;
	// 	this.selectedProject = this.projectManager.getProjectInfoByPath(this.projectPath)
	// }
	constructor(
		private container: HTMLElement,
		private plugin: ProjectTrackerPlugin,
		private timeTracker: TimeTracker,
		private projectManager: MyProjectManager,
		private projectPath?: string 
	) {
		super();
		this.container = container;
		// console.log("refreshAllocations from timeDashboard constructor")
		// void this.timeTracker.refreshAllocations();
		this.selectedProject = this.projectManager.getProjectInfoByPath(this.projectPath)
	}

	getViewType(): string {
		return TIME_DASHBOARD_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Time dashboard";
	}

	getIcon(): string {
		return 'clock';
	}

	async onOpen(): Promise<void> {
		this.registerEvent(
			this.timeTracker.on("time-tracker-updated", () => {
				void this.updateDashboard()
			})
		);
		this.registerEvent(
			this.plugin.events.on("settings-updated", () => {
				void this.updateDashboard()
			})
		);
		this.registerEvent(
			this.timeTracker.on("time-allocations-updated", () => {
				// when a session is started, stopped, or a whole one is added
				void this.updateDashboard()
			})
		);
		await this.buildDashboard();

/*		this.app.workspace.onLayoutReady(() => {
			// we need to wait until the layout is ready, then we can read the allocation log

			void this.updateDashboard();
		})*/
		

		this.refreshInterval = window.setInterval(() => {
			void this.updateDashboard();
		}, 60000);
	}

	async onClose(): Promise<void> {
		if (this.refreshInterval !== null) {
			window.clearInterval(this.refreshInterval);
			this.refreshInterval = null;
		}
	}

	async selectProject (projectPath: string) {
		this.container.empty()
		const project = this.projectManager.getProjectInfoByPath(projectPath)
		if (project === undefined) {
			throw new Error(`Project not found: ${projectPath}`);
		}
		this.selectedProject = project
		await this.buildDashboard()
		void this.updateSessionRows();
	}

	async refresh(): Promise<void> {
		await this.updateDashboard();
	}

	private async buildDashboard () {
		this.container.addClass("single-project-section")
		this.container.addClass("project-section")
		const mainSection = this.container.createEl("section", { cls: "dashboard font-size-12" });

		// const controlSection = mainSection.createDiv({ cls: 'project-controls', attr: { name: "table-filters" } });

		// const dashboardContainer = this.container.createEl("section", { cls: 'dashboard font-size-12 text-centered' });

		// controlSection.createEl("h1", {
		// 	text: "Time tracker",
		// 	cls: 'text-centered'
		// });
		const controlSection = mainSection.createDiv({ cls: 'project-controls control-col' });
		

		const centerSection = controlSection.createDiv({ cls: "center-content summary-controls" })
		/*new ButtonComponent(centerSection)
			.setButtonText("Update weekly goals")
			// .setClass("todo-dashboard-button")
			.onClick(async () => {
				const dateKey = getDateKey(undefined, "week");
				const startWeek = this.timeTracker.weeklyTimePlans[dateKey] ? dateKey : getDateKey(undefined, "week", -1)
				const prevAllocation = this.timeTracker.weeklyTimePlans[startWeek] ?? {}

				new TimeAllocModal(this.app, {
					dateKey: dateKey,
					projects: this.projectManager.getActiveProjects(),
					previousAlloc: prevAllocation,
					onSubmit: async (request) => {
						await this.timeTracker.setWeeklyAllocations(
							request
						);

					}
				}).open();
			});*/

		/*this.stopAllDiv = controlSection.createDiv({ cls: "control-col" })
		this.stopAllDiv.createDiv({ text: "Active sessions", cls: "font-size-12" })
		const lowerDiv = this.stopAllDiv.createDiv({cls: "summary-controls control-row"})
		// this.stopAllDiv.setCssStyles({ fontSize: "small" })
		new ButtonComponent(lowerDiv)
			.setButtonText("Stop all")
			.setClass("font-size-12")
			.onClick(async () => {
				await this.timeTracker.stopSessions()
			})
		// .buttonEl.setCssStyles({ fontSize: "small" })
		new ButtonComponent(lowerDiv)
			.setButtonText("Stop all at...")
			.setClass("font-size-12")
			.onClick(async () => {

				const activeSessions = await this.timeTracker.getActiveSessions()
				const sessionDisplayInfo = activeSessions.map(session => {
					const project = this.projectManager.getProjectInfoByPath(session.projectPath);
					return {
						projectName: project?.name ?? "missing",
						startTime: session.start
					}
				})
				new TimeModal(this.app, {
					mode: 'stopAll',
					sessions: sessionDisplayInfo,
					onSubmit: async (timestamp: Date) => {

						await this.timeTracker.stopSessions(timestamp);
					}
				}).open();

			})*/

		this.createFilterControls(centerSection)

		// if (!this.selectedProject) {
		// this.createGroupingControls(centerSection)
		// }

		const sessionSection = mainSection.createDiv({ cls: 'table-scroll-area' });
		this.sessionTableEl = sessionSection.createEl('table', { cls: 'dashboard-table' });
		// const tableDiv = this.contentEl.createDiv({ cls: "dashboard font-size-12" })
		// this.sessionTableEl = tableDiv.createEl('table', {cls: 'dashboard-table time-table'});

		// create colgroup so we can specify column sizes
		const sessionCols = this.getVisibleCols()
		createTableColGroup(this.sessionTableEl, sessionCols)

		this.createSessionTableHeaders(this.sessionTableEl, sessionCols)

		this.sessionTableBodyEl = this.sessionTableEl.createEl('tbody');
		
		// Summary table creation
		
		// const summarySection = this.contentEl.createDiv({cls: 'dashboard font-size-12'});

		// summarySection.createEl("h3", {
		// 	text: "By client",
		// 	cls: 'text-centered'
		// });

		// this.summaryTable = new TimeSummaryTable(
		// 	this.timeTracker,
		// 	this.projectManager,
		// 	summarySection,
		// 	{
		// 		period: "week",
		// 		offset: 0,
		// 		summaryFormat: "sidebar"
		// 	}
		// )

	}

	async updateDashboard(): Promise<void> {
		await this.updateSessionRows();
		await this.summaryTable?.updateSummaryRows();
		// const activeSessions = await this.timeTracker.getActiveSessions()
		// this.stopAllDiv.toggleVisibility(activeSessions.length > 0)
	}

	private getVisibleCols(): Array<
		[SessionColumnField, TableColumn]
		> {
		let colOrder: SessionColumnField[]

		if (this.selectedProject) {
			colOrder = [
				"sessionStatus",
				"startTS",
				"endTS",
				"duration",
				"note",
				"sessionOptions"
			]
		} else {
			switch (this.groupBy) {
				case 'project':
					colOrder = [
						"collapse",
						"project",
						"sessionStatus",
						"startTS",
						"endTS",
						"duration",
						"note",
						"sessionOptions"
					];
					break;
				case 'date':
					colOrder =[
						"collapse",
						"sessionStatus",
						"project",
						"startTS",
						"endTS",
						"duration",
						"note",
						"sessionOptions"
					];
					break;

				case 'none':
				default:
					colOrder = [
						"sessionStatus",
						"project",
						"startTS",
						"endTS",
						"duration",
						"note",
						"sessionOptions"
					];
					break
			}
		}
				
		return colOrder.map(field => [
			field,
			SESSION_COLS[field]
		])

	}

	private createFilterControls (section: HTMLElement) {
		const filterDiv = section.createDiv({ cls: 'summary-controls' });
		
		filterDiv.createEl("label", { text: 'Filter to:' })
		
		for (const filter of SESSION_TIME_FILTERS) {
			const button = new ButtonComponent(filterDiv)

				.setButtonText(filter)
				.onClick(async () => {
					// const value = filterSelect.value;
					this.filterBy = filter;
					await this.rebuildSessionTable();

				});
			// button.setClass("project-controls")

			this.filterButtons.set(filter, button);
		}
		this.filterRangeDiv = filterDiv.createDiv({ cls: 'summary-controls' });
		this.filterRangeDiv.createEl("label", { text: 'From:' })
		const startField = this.filterRangeDiv.createEl("input", { type: "datetime-local" });
		this.filterRangeDiv.createEl("label", { text: 'To:' })
		const endField = this.filterRangeDiv.createEl("input", { type: "datetime-local" });
		this.filterDates = [startField, endField]
	}
/*
	private createGroupingControls (section: HTMLElement) {
		const groupingSection = section.createDiv({ cls: 'summary-controls' })
		groupingSection.createEl("label", { text: 'Group by:' })
		// const buttonDiv = groupingSection.createDiv({ "cls": "project-controls" })

		// Create grouping buttons 
		// To add a new value, update Todo_Group_Fields in types.ts and then 
		for (const group of getGroupOptions(SESSION_COLS)) {
			const button = new ButtonComponent(groupingSection)

				.setButtonText(group.label)
				.onClick(async () => {
					this.groupBy = group.value;
					this.collapsedGroups.clear();
					await this.rebuildSessionTable();
				});
			// button.setClass("project-controls")

			this.groupButtons.set(group.value, button);
		}
	}
*/
	private createSessionTableHeaders(
		table: HTMLTableElement,
		columns: Array<[SessionColumnField, TableColumn]>
	): void {
		const thead = table.createEl('thead');
		const row = thead.createEl('tr');

		for (const [field, column] of columns) {
			const header = row.createEl('th');

			if (!column.centered) {
				header.addClass("left-align")
			}

			if (column.sortable) {
				const button = new ButtonComponent(header)
					// .setButtonText(column.label)
					// .setClass("todo-dashboard-button")
					.onClick(async () => {
						// group is collapsed, uncollapse it
						this.updateSort(field);
						await this.updateSessionRows();
					});
				this.sortButtons.set(field, button);
			} else {
				header.setText(column.label)
			}
		}
		updateSortButtons(this.sortButtons, this.sortBy, SESSION_COLS);
	}

	private updateSort(field: SessionColumnField) {
		const index = this.sortBy.findIndex(sort => sort.field === field);

		if (index === -1) {
			// index of -1 means it's not in the list at all, add it
			this.sortBy.unshift({
				field,
				dir: "asc"
			});
		} else {
			const sort = this.sortBy[index];
			if (sort!.dir === "asc") {
				// currently ascending, change to descending
				sort!.dir = "desc";

				// move to front of array
				this.sortBy.splice(index, 1);
				this.sortBy.unshift(sort!);
			} else {
				// dir can only be asc, desc, or none (not present)
				this.sortBy.splice(index, 1);
			}
		}


		updateSortButtons(this.sortButtons, this.sortBy, SESSION_COLS);

	}

	// async updateSummaries(): Promise<void> {
	// 	const activeSessions = await this.timeTracker.getActiveSessions();
	// 	this.activeSessionMap = new Map(
	// 		activeSessions.map(session => [session.projectPath, session])
	// 	);


	// 	this.timeSummaries = await this.timeTracker.getCurrentTimeSummaries();
		
		
	// }

	async updateSessionRows(): Promise<void> {
		//const projects = this.projectManager.getActiveProjects();
		// await this.updateSummaries();

		const newBody = createEl('tbody')

		await this.buildSessionTableBody(newBody)

		this.sessionTableBodyEl?.replaceWith(newBody);
		this.sessionTableBodyEl = newBody;

	}

	async rebuildSessionTable (): Promise<void> {
		this.filterRangeDiv.toggleVisibility(this.filterBy === "All")

		const newTable = createEl('table', { cls: 'dashboard-table' })

		const columns = this.getVisibleCols();
		createTableColGroup(newTable, columns);
		this.createSessionTableHeaders(newTable, columns);
		const newBody = newTable.createEl('tbody')
		await this.buildSessionTableBody(newBody);

		this.sessionTableEl.replaceWith(newTable);
		this.sessionTableEl = newTable;
		this.sessionTableBodyEl = newBody;
	}

	private async buildSessionTableBody (tbody: HTMLTableSectionElement): Promise<void> {
		this.updateFilterByButtons();

		const projects = this.projectManager.getProjects();
		this.projectMap = new Map(
			projects.map(project => [project.file.path, project.name])
		);

		let sessions = await this.timeTracker.getProjectSessions(this.selectedProject?.file.path);

		if (this.filterBy !== "All") {
			const dateStart = this.filterDates[1]!.value ? new Date(this.filterDates[1]!.value) : undefined;
			const dateEnd = this.filterDates[2]!.value ? new Date(this.filterDates[2]!.value) : undefined;
			
			sessions = this.timeTracker.sessionFilterDateRange(sessions, dateStart, dateEnd)
		}
		sessions = sortItems(
			sessions,
			this.sortBy,
			(a, b, field) => this.compareProjects(a, b, field)
		)

		// const groups = this.groupSessions(sessions)

		for (const session of sessions) {

			// for (const [, project] of group.projects.entries()) {
				// let groupPos: GroupPosition = null;
				// if (index === 0) {
				// 	groupPos = "first";
				// } else if (index === group.projects.length - 1) {
				// 	groupPos = "last"
				// } else {
				// 	groupPos = "middle"
				// }
				

				this.createSessionRow(
					tbody,
					session,
					// groupPos
				);
			// }
		}

		// const activeSessions = await this.timeTracker.getActiveSessions();

		// this.createSummaryRow(tbody)

		// const activeSessions = await this.timeTracker.getActiveSessions();
		// if (activeSessions.length > 0) {
		// 	this.createStopRow(tbody)
		// } 
		

	}

	private createSessionRow(
		target: HTMLTableSectionElement,
		session: SessionData,
		// groupPos: GroupPosition = null
	) {

		const row = target.createEl('tr');
		/*// adjust formatting based on whether time for the week has been met
		if (this.timeTracker.currWeekAllocations[project.file.path]) {
			const weekMinutes = this.timeSummaries.week.project.get(project.file.path) ?? 0;
			const targetMinutes = (this.timeTracker.currWeekAllocations[project.file.path] ?? 0) * 60
			const timePercent = weekMinutes / targetMinutes

			if (timePercent >= 1) {
				row.addClass("time-goal-met")
			} else if (timePercent >= 0.75) {
				row.addClass("time-goal-near")
			}
		}*/

		for (const [field, column] of this.getVisibleCols()) {

			const cell = row.createEl("td");
			if (!column.centered) {
				cell.addClass("left-align")
			}
			this.renderSessionCell(cell, field, session);
		}

	}

	// private createStopRow(target: HTMLTableSectionElement) {
	// 	const row = target.createEl('tr');

	// 	for (const [field,] of this.getVisibleCols()) {
	// 		const cell = row.createEl("td", {cls: 'summary-row'});
	// 		this.renderTimeStopRowCell(cell, field);
	// 	}
		
	// }

/*	private createSummaryRow(
		target: HTMLTableSectionElement,
		//hasActiveSessions: boolean
	) {
		const row = target.createEl('tr');

		for (const [field,] of this.getVisibleCols()) {
			const cell = row.createEl("td", { cls: 'summary-row' });
			this.renderTimeSummaryRowCell(cell, field);
		}

	}*/

	private renderSessionCell(
		cell: HTMLTableCellElement,
		field: SessionColumnField,
		session: SessionData,

	): void {
		// const activeSession = this.activeSessionMap.get(session.file.path);

		switch (field) {
			case "sessionStatus":
				{
					cell.addClass("time-progress-cell")
					// const isActive = activePaths.has(project.file.path);
					if (session.active) {
						const indicator = cell.createDiv({ cls: "active-indicator center-align active" });
						indicator.createDiv({ cls: "blinky-circle-green" })
						const span = indicator.createSpan();  //⏲
						span.appendChild(createStatusIcon(true))
					}
					break; 
				}
			case "project":
				{  // curly braces needed to avoid warning about "unexpected lexical declaration" because we're defining a const
					const projectName = session.projectPath ? this.projectMap.get(session.projectPath) ?? "Unknown" : "None";
					cell.addClass("left-align")
					// cell.addClass("left-indent")
					new ButtonComponent(cell)
						.setButtonText(projectName)
						.setClass("left-align")
						.onClick(async (event) => {
							event.preventDefault();
							void this.plugin.openProjectinTracker(session.projectPath)

						});

					break;
/*
					const projectLink = cell.createEl("a", { text: project.name });
					projectLink.addEventListener("click", (event) => {
						event.preventDefault();
						const existingLeaf = this.app.workspace.getLeavesOfType(
							"markdown"
						).find(leaf => {
							const view = leaf.view;
							return view.getState().file === project.file.path;
						});

						if (existingLeaf) {
							void this.app.workspace.revealLeaf(existingLeaf);
						} else {
							void this.app.workspace.getLeaf(false).openFile(project.file);
						}
					});

					break;
*/
				}

			case "startTS":
				{
					const startTime = session.start;
					const startTimeText = formatDate(startTime, "datetime_short");
					cell.setText(startTimeText);
					break;
				}

			case "endTS":
				{
					const endTime = session.end;
					const endTimeText = endTime === null ? "" : formatDate(endTime, "datetime_short");
					cell.setText(endTimeText);
					
					break;
				}
			case "duration":
				{
					const startTime = session.start.getTime();
					const endTime = session.end === null ? new Date().getTime() : session.end.getTime();
					const durationMinutes = Math.round(
						(endTime - startTime) / (1000 * 60)
					);
					const durationText = formatMinutesToDuration(durationMinutes)
					cell.setText(durationText);
					break;
				}
			case "note":
				{
					cell.setText(session.note ?? "");
					break;
				}

			case 'sessionOptions':
				{
					new ButtonComponent(cell)
						.setIcon("ellipsis")
						// .setButtonText("Action")
						.setClass("dashboard")
						.onClick(async (event: MouseEvent) => {

							const menu = new Menu();

							menu.addItem((item) => {
								item.setTitle("Edit")
									.onClick(async () => {
										this.timeTracker.sessionHandler({ mode: "edit", session: session })
										// await this.timeTracker.editSession(session)
									});
							});

							menu.addItem((item) => {
								item.setTitle("Delete")
									.onClick(async () => {
										await this.timeTracker.deleteTimeSession(session.id);
									});
							});


							menu.showAtMouseEvent(event);
						})

					break;
				}

			
		}
	}

	private updateFilterByButtons (): void {
		for (const [field, button] of this.filterButtons) {
			button.buttonEl.toggleClass(
				"button-selected",
				this.filterBy === field
			)
		}
	}
	/*
	private renderTimeStopRowCell(
		cell: HTMLTableCellElement,
		field: SessionColumnField
	): void {

		cell.addClass('summary-row')

		switch (field) {
			case "project":
				{  // curly braces needed to avoid warning about "unexpected lexical declaration" because we're defining a const
					cell.setText("All active projects")

					break;
				}

			// case "hoursToday":
			// 	{
			// 		const dailyTimeSum = this.dayTimeSumByPath.get(project.file.path);
			// 		const dailyTimeText = formatMinutesToDuration(dailyTimeSum?.totalMinutes ?? 0);
			// 		cell.setText(dailyTimeText);


			// 		break;
			// 	}

			// case 'hoursWeek':
			// 	{
			// 		const weekTimeSum = this.weekTimeSumByPath.get(project.file.path);
			// 		const weekTimeText = formatMinutesToDuration(weekTimeSum?.totalMinutes ?? 0);
			// 		cell.setText(weekTimeText);

			// 		break;
			// 	}

			case 'sessionStart': {
				const button = new ButtonComponent(cell)
					.setButtonText("Stop")
					// .setClass("")
					.onClick(async () => {
						await this.timeTracker.stopSessions()
					})

				button.buttonEl.addEventListener("contextmenu", (event) => {
					event.preventDefault();

					// right-click menu
					const menu = new Menu();

					menu.addItem((item) => {
						item.setTitle("Stop at")
							.onClick(async () => {
								const activeSessions = await this.timeTracker.getActiveSessions()
								const sessionDisplayInfo = activeSessions.map(session => {
									const project = this.projectManager.getProjectInfoByPath(session.projectPath);
									return {
										projectName: project?.name ?? "missing",
										startTime: session.start
									}
								})
								new TimeModal(this.app, {
									mode: 'stopAll',
									sessions: sessionDisplayInfo,
									onSubmit: async (timestamp: Date) => {

										await this.timeTracker.stopSessions(timestamp);
									}
								}).open();

							});
						menu.showAtMouseEvent(event);
					});
				})

				break;
			}

			case 'sessionAt':
				new ButtonComponent(cell)
					.setButtonText("Stop at")
					.onClick(async () => {
						const activeSessions = await this.timeTracker.getActiveSessions()
						const sessionDisplayInfo = activeSessions.map(session => {
							const project = this.projectManager.getProjectInfoByPath(session.projectPath);
							return {
								projectName: project?.name ?? "missing",
								startTime: session.start
							}
						})
						new TimeModal(this.app, {
							mode: 'stopAll',
							sessions: sessionDisplayInfo,
							onSubmit: async (timestamp: Date) => {

								await this.timeTracker.stopSessions(timestamp);
							}
						}).open();


					})

				break;

			default:

				break;



		}
	}*/

	/*private renderTimeSummaryRowCell(
		cell: HTMLTableCellElement,
		field: SessionColumnField
	): void {

		cell.addClass('summary-row')

		switch (field) {
			case "project":
				{  
					cell.setText("Total")
					cell.addClass("left-align")
					break;
				}

			case "hoursToday":
				{
					const dailyTimeSum = this.timeSummaries.day.total ?? 0;
					const dailyTimeText = formatMinutesToDuration(dailyTimeSum);
					cell.setText(dailyTimeText);
					break;
				}

			case "hoursWeek":
				{
					const weekTimeSum = this.timeSummaries.week.total ?? 0;
					const weekTimeText = formatMinutesToDuration(weekTimeSum);
					cell.setText(weekTimeText);

					break;
				}
			
			*//*case 'sessionStart': {
				if (hasActiveSessions) {
					const button = new ButtonComponent(cell)
						.setButtonText("Stop")
						// .setClass("")
						.onClick(async () => {
							await this.timeTracker.stopSessions()
						})

					button.buttonEl.addEventListener("contextmenu", (event) => {
						event.preventDefault();

						// right-click menu
						const menu = new Menu();

						menu.addItem((item) => {
							item.setTitle("Stop at")
								.onClick(async () => {
									const activeSessions = await this.timeTracker.getActiveSessions()
									const sessionDisplayInfo = activeSessions.map(session => {
										const project = this.projectManager.getProjectInfoByPath(session.projectPath);
										return {
											projectName: project?.name ?? "missing",
											startTime: session.start
										}
									})
									new TimeModal(this.app, {
										mode: 'stopAll',
										sessions: sessionDisplayInfo,
										onSubmit: async (timestamp: Date) => {

											await this.timeTracker.stopSessions(timestamp);
										}
									}).open();

								});
							menu.showAtMouseEvent(event);
						});
					})
				}
				break;
			}

			case 'sessionAt':
				if (hasActiveSessions) {
					new ButtonComponent(cell)
						.setButtonText("Stop at")
						.onClick(async () => {
							const activeSessions = await this.timeTracker.getActiveSessions()
							const sessionDisplayInfo = activeSessions.map(session => {
								const project = this.projectManager.getProjectInfoByPath(session.projectPath);
								return {
									projectName: project?.name ?? "missing",
									startTime: session.start
								}
							})
							new TimeModal(this.app, {
								mode: 'stopAll',
								sessions: sessionDisplayInfo,
								onSubmit: async (timestamp: Date) => {

									await this.timeTracker.stopSessions(timestamp);
								}
							}).open();


						})
				}
				break;*//*

			default:

				break;



		}
	}*/

	private compareProjects(
		a: SessionData,
		b: SessionData,
		field: SessionColumnField
	): number {
		switch (field) {

			case "project": {
				const projectA = a.projectPath ?? "";
				const projectB = b.projectPath ?? "";

				return projectA.localeCompare(projectB);
			}

			case "startTS": {
				const dateA = new Date(a.start).getTime()
				const dateB = new Date(b.start).getTime()
				return dateA - dateB;
			}

			default:
				// we list all the sortable fields here, and if the field isn't sortable return 0 which means the values are equivalent (for this comparison)
				return 0;

		}
	}
	/*
	private groupSessions(
		sessions: SessionData[]
	): SessionGroup[] {
		if (this.groupBy === "none") {
			return [{
				key: "all",
				label: "",
				sessions
			}];
		}
		const groups = new Map<string, SessionData[]>();

		for (const session of sessions) {
			const key = this.getGroupKey(session);

			if (!groups.has(key)) {
				groups.set(key, []);
			}

			groups.get(key)!.push(session);
		}

		// Get the group labels after the groups are assembled so you only have to get each group label once instead of per item
		return Array.from(groups.entries()).map(
			([key, sessions]) => ({
				key,
				label: this.getGroupLabel(key),
				sessions
			})
		);
	}

	private getGroupKey(
		session: SessionData,
	): string {
		// Needs a case statement for each item in types.Todo_Group_Fields to handle returning the group's key, based on the selected grouping
		switch (this.groupBy) {
			case "primary":
				return normalizeWikiLink(String(project.client))

			// case "project":
			// 	return String(project.file.path)

			default:
				return "";
		}
	}

	private getGroupLabel(
		key: string
	): string {
		// Needs a case statement for each item in types.Todo_Group_Fields to handle returning the individual group name, based on the selected grouping
		switch (this.groupBy) {
			case "primary":
				return key;

			// case "project":
			// 	return key ? this.projectMap.get(key) ?? "Unknown" : "None";

			default:
				return "";
		}
	}*/
}

