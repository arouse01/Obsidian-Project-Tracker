import {
	ItemView,
	WorkspaceLeaf,
	ButtonComponent,
	Menu
} from 'obsidian';
import { MyProjectManager } from '@/projects/projectManager';
import {
	formatMinutesToDuration,
	normalizeWikiLink,
	createStatusIcon,
	createProgressWheel,
    // dateKeyToDate,
    getDateKey
} from '@/utils/utils';
import {
	ProjectInfo,
	SessionData,
	TimeSummaryStore
} from '@/utils/types'
import { TimeTracker } from '@/time/timeTracker';
import { TimeModal } from '@/time/timeModal';
import { TIME_DASHBOARD_VIEW_TYPE } from '@/utils/constants'
import {
	TableColumn,
	updateSortButtons,
	createTableColGroup,
	sortItems,
	// GroupPosition
} from '@/utils/tableFunctions';
import {
	TIME_COLS,
	TimeColumnField,
	TimeSort,
	ProjectGroup,
	ProjectColumnField
} from '@/utils/tableConstants'
import { TimeSummaryTable } from '@/time/timeSummaryTable'
import { TimeAllocModal } from './timeAllocModal';
import ProjectTrackerPlugin from '../main';

/**
 * Time summary sidebar class, independent of the trackerView
 */

export class TimeDashboardView extends ItemView {
	private timeSummaries: TimeSummaryStore = {
		day: {
			project: new Map(),
			client: new Map(),
			total: 0
		},
		week: {
			project: new Map(),
			client: new Map(),
			total: 0
		},
		month: {
			project: new Map(),
			client: new Map(),
			total: 0
		}
	};
	private sortBy: TimeSort[] = [
		{ field: "project", dir: "asc" }
	];
	private sortButtons = new Map<TimeColumnField, ButtonComponent>();

	private groupBy: string = "primary";

	private projectTableBodyEl!: HTMLTableSectionElement;
	private summaryTable!: TimeSummaryTable;
	private stopAllDiv!: HTMLDivElement;
	private refreshInterval: number | null = null;

	private activeSessionMap = new Map<string, SessionData>();

	// private dayTimeSumByPath = new Map<string, TimeSummary>

	constructor(
		leaf: WorkspaceLeaf,
		private plugin: ProjectTrackerPlugin,
		private timeTracker: TimeTracker,
		private projectManager: MyProjectManager
	) {
		super(leaf);
		// console.log("refreshAllocations from timeDashboard constructor")
		// void this.timeTracker.refreshAllocations();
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

		this.app.workspace.onLayoutReady(() => {
			// we need to wait until the layout is ready, then we can read the allocation log

			void this.updateDashboard();
		})
		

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

	async refresh(): Promise<void> {
		await this.updateDashboard();
	}

	private async buildDashboard() {
		const dashboardContainer = this.contentEl.createEl("section", {cls: 'dashboard font-size-12 text-centered'});

		// controlSection.createEl("h1", {
		// 	text: "Time tracker",
		// 	cls: 'text-centered'
		// });
		const controlSection = dashboardContainer.createDiv({ cls: 'project-controls control-col' });
		

		const centerSection = controlSection.createDiv({ cls: "center-content summary-controls" })
		new ButtonComponent(centerSection)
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
			});

		this.stopAllDiv = controlSection.createDiv({ cls: "control-col" })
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
					onSubmit: async (data) => {
						await this.timeTracker.handleTimeModalOutput(data);
						// await this.timeTracker.stopSessions(timestamp, undefined, noteText);
					}
				}).open();

			})
		const tableDiv = this.contentEl.createDiv({ cls: "dashboard font-size-12" })
		const tableMainEl = tableDiv.createEl('table', {cls: 'dashboard-table time-table'});

		// create colgroup so we can specify column sizes
		const timeCols = this.getVisibleCols()
		createTableColGroup(tableMainEl, timeCols)

		this.createTimeTableHeaders(tableMainEl, timeCols)

		this.projectTableBodyEl = tableMainEl.createEl('tbody');
		
		// Summary table creation
		
		const summarySection = this.contentEl.createDiv({cls: 'dashboard font-size-12'});

		summarySection.createEl("h3", {
			text: "By client",
			cls: 'text-centered'
		});

		this.summaryTable = new TimeSummaryTable(
			this.timeTracker,
			this.projectManager,
			summarySection,
			{
				period: "week",
				offset: 0,
				summaryFormat: "sidebar"
			}
		)

	}

	async updateDashboard(): Promise<void> {
		await this.updateTimeRows();
		await this.summaryTable?.updateSummaryRows();
		const activeSessions = await this.timeTracker.getActiveSessions()
		this.stopAllDiv.toggleVisibility(activeSessions.length > 0)
	}

	private getVisibleCols(): Array<
		[TimeColumnField, TableColumn]
		> {
		const colOrder: TimeColumnField[] = [
			"sessionStatus",
			"project",
			"weekProgress",
			"hoursToday",
			"hoursWeek",
			"sessionStart"
		]
				
		return colOrder.map(field => [
			field,
			TIME_COLS[field]
		])

	}

	private createTimeTableHeaders(
		table: HTMLTableElement,
		columns: Array<[TimeColumnField, TableColumn]>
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
						await this.updateTimeRows();
					});
				this.sortButtons.set(field, button);
			} else {
				header.setText(column.label)
			}
		}
		updateSortButtons(this.sortButtons, this.sortBy, TIME_COLS);
	}

	private updateSort(field: TimeColumnField) {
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


		updateSortButtons(this.sortButtons, this.sortBy, TIME_COLS);

	}

	async updateSummaries(): Promise<void> {
		const activeSessions = await this.timeTracker.getActiveSessions();
		this.activeSessionMap = new Map(
			activeSessions.map(session => [session.projectPath, session])
		);


		this.timeSummaries = await this.timeTracker.getCurrentTimeSummaries();
		
		
	}

	async updateTimeRows(): Promise<void> {
		//const projects = this.projectManager.getActiveProjects();
		await this.updateSummaries();

		const newBody = createEl('tbody')

		await this.buildTimeTableBody(newBody)

		this.projectTableBodyEl?.replaceWith(newBody);
		this.projectTableBodyEl = newBody;

	}

	private async buildTimeTableBody(tbody: HTMLTableSectionElement): Promise<void> {

		let projects = this.projectManager.getActiveProjects();

		projects = sortItems(
			projects,
			this.sortBy,
			(a, b, field) => this.compareProjects(a, b, field)
		)

		const groups = this.groupProjects(projects)

		for (const group of groups) {

			for (const [, project] of group.projects.entries()) {
				// let groupPos: GroupPosition = null;
				// if (index === 0) {
				// 	groupPos = "first";
				// } else if (index === group.projects.length - 1) {
				// 	groupPos = "last"
				// } else {
				// 	groupPos = "middle"
				// }
				

				this.createTimeRow(
					tbody,
					project,
					// groupPos
				);
			}
		}

		// const activeSessions = await this.timeTracker.getActiveSessions();

		this.createSummaryRow(tbody)

		// const activeSessions = await this.timeTracker.getActiveSessions();
		// if (activeSessions.length > 0) {
		// 	this.createStopRow(tbody)
		// } 
		

	}

	private createTimeRow(
		target: HTMLTableSectionElement,
		project: ProjectInfo,
		// groupPos: GroupPosition = null
	) {

		const row = target.createEl('tr');
		// adjust formatting based on whether time for the week has been met
		if (this.timeTracker.currWeekAllocations[project.file.path]) {
			const weekMinutes = this.timeSummaries.week.project.get(project.file.path) ?? 0;
			const targetMinutes = (this.timeTracker.currWeekAllocations[project.file.path] ?? 0) * 60
			const timePercent = weekMinutes / targetMinutes

			if (timePercent >= 1) {
				row.addClass("time-goal-met")
			} else if (timePercent >= 0.75) {
				row.addClass("time-goal-near")
			}
		}

		for (const [field,] of this.getVisibleCols()) {

			const cell = row.createEl("td");

			this.renderTimeCell(cell, field, project);
		}

	}

	// private createStopRow(target: HTMLTableSectionElement) {
	// 	const row = target.createEl('tr');

	// 	for (const [field,] of this.getVisibleCols()) {
	// 		const cell = row.createEl("td", {cls: 'summary-row'});
	// 		this.renderTimeStopRowCell(cell, field);
	// 	}
		
	// }

	private createSummaryRow(
		target: HTMLTableSectionElement,
		//hasActiveSessions: boolean
	) {
		const row = target.createEl('tr');

		for (const [field,] of this.getVisibleCols()) {
			const cell = row.createEl("td", { cls: 'summary-row' });
			this.renderTimeSummaryRowCell(cell, field);
		}

	}

	private renderTimeCell(
		cell: HTMLTableCellElement,
		field: TimeColumnField,
		project: ProjectInfo,
		// groupPos: GroupPosition
	): void {
		const activeSession = this.activeSessionMap.get(project.file.path);

		switch (field) {
			case "sessionStatus":
				{
					cell.addClass("time-progress-cell")
					// const isActive = activePaths.has(project.file.path);
					if (activeSession) {
						const indicator = cell.createDiv({ cls: "active-indicator center-align active" });
						indicator.createDiv({ cls: "blinky-circle-green" })
						const span = indicator.createSpan();  //⏲
						span.appendChild(createStatusIcon(true))
					}
					break; 
				}
			case "weekProgress":
				{
					cell.addClass("time-progress-cell")
					const progressDiv = cell.createDiv({ cls: "active-indicator" })
					const targetMinutes = (this.timeTracker.currWeekAllocations[project.file.path] ?? 0) * 60
					// progressDiv.addClass("center-align")
					if (targetMinutes > 0) {

						const weekMinutes = this.timeSummaries.week.project.get(project.file.path) ?? 0;
						
						const timePercent = weekMinutes / targetMinutes
						const span = progressDiv.createSpan();  //⏲
						span.appendChild(createProgressWheel(timePercent))

						const currHours = formatMinutesToDuration(weekMinutes, "hours")
						const targetHours = formatMinutesToDuration(targetMinutes, "hours")

						const textDiv = cell.createDiv({ cls: "font-size-10" })
						textDiv.appendText(`${currHours}/`)
						textDiv.createEl('wbr')
						textDiv.appendText(`${targetHours}h`)
						const targetText = `${currHours}/${targetHours}h`
						const percent = Math.round(timePercent * 100)
						cell.title = `${targetText} (${percent}%)`
						
					}
					break
				}
			case "project":
				{  // curly braces needed to avoid warning about "unexpected lexical declaration" because we're defining a const
					cell.addClass("left-align")
					// cell.addClass("left-indent")
					new ButtonComponent(cell)
						.setButtonText(project.name)
						.setClass("left-align")
						.onClick(async (event) => {
							event.preventDefault();
							void this.plugin.openProjectinTracker(project.file.path)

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

			case "hoursToday":
				{
					const dailyTimeSum = this.timeSummaries.day.project.get(project.file.path) ?? 0;
					const dailyTimeText = formatMinutesToDuration(dailyTimeSum);
					cell.setText(dailyTimeText);
					break;
				}

			case "hoursWeek":
				{
					const weekTimeSum = this.timeSummaries.week.project.get(project.file.path) ?? 0;
					const weekTimeText = formatMinutesToDuration(weekTimeSum);
					cell.setText(weekTimeText);
					
					break;
				}

			case "hoursMonth":
				{
					const monthTimeSum = this.timeSummaries.month.project.get(project.file.path) ?? 0;
					const monthTimeText = formatMinutesToDuration(monthTimeSum);
					cell.setText(monthTimeText);
					break;
				}

			case 'sessionStart': {
				const cellDiv = cell.createDiv({ cls: "centered-cell" })
				const button = new ButtonComponent(cellDiv)
					.setButtonText(activeSession ? "Stop" : "Start")
					.setClass("dashboard")
					.onClick(async () => {
						if (activeSession) {
							await this.timeTracker.stopSessions(undefined, project)
						} else {
							await this.timeTracker.startProjectSession(project)
						}
						void this.updateTimeRows()
					})
				button.buttonEl.addEventListener("contextmenu", (event) => {
						event.preventDefault();

						// right-click menu
						const menu = new Menu();

						menu.addItem((item) => {
							item.setTitle(activeSession ? "Stop at" : "Start at")
								.onClick(async () => {
									if (activeSession) {
										new TimeModal(this.app, {
											mode: 'stop',
											session: {
												projectName: project.name,
												startTime: activeSession.start
											},
											onSubmit: async (data) => {
												await this.timeTracker.handleTimeModalOutput(data, project);
												// await this.timeTracker.stopSessions(
												// 	timestamp,
												// 	project,
												// 	noteText
												// );
												void this.updateTimeRows()
											}
										}).open();
									} else {
										new TimeModal(this.app, {
											mode: 'start',
											projectPath: project.file.path,
											onSubmit: async (data) => {
												await this.timeTracker.handleTimeModalOutput(data, project);
												// await this.timeTracker.startProjectSession(
												// 	project,
												// 	timestamp,
												// 	undefined,
												// 	noteText
												// );
												void this.updateTimeRows()
											}
										}).open();
									}
								});
						});

						menu.addItem((item) => {
							item.setTitle("Add session")
								.onClick(async () => {
									new TimeModal(this.app, {
										mode: 'add',
										projectPath: project.file.path,
										onSubmit: async (data) => {
											await this.timeTracker.handleTimeModalOutput(data, project);
											// await this.timeTracker.addCompleteSession(
											// 	project,
											// 	startTimestamp,
											// 	stopTimestamp,
											// 	noteText
											// );
											void this.updateTimeRows()
										}
									}).open();
								});
						});

						menu.showAtMouseEvent(event);
					})


				new ButtonComponent(cellDiv)
					.setIcon("chevron-down")
					// .setButtonText(activeSession ? "Stop at" : "Start at")
					.setClass("dashboard")
					.onClick((event: MouseEvent) => {
						// event.preventDefault();

						const menu = new Menu();

						menu.addItem((item) => {
							item.setTitle(activeSession ? "Stop" : "Start")
								.onClick(async () => {
									if (activeSession) {
										await this.timeTracker.stopSessions(undefined, project)
									} else {
										await this.timeTracker.startProjectSession(project)
									}
									void this.updateTimeRows()
								});
						});

						menu.addItem((item) => {
							item.setTitle(activeSession ? "Stop at" : "Start at")
								.onClick(async () => {
									if (activeSession) {
										new TimeModal(this.app, {
											mode: 'stop',
											session: {
												projectName: project.name,
												startTime: activeSession.start
											},
											onSubmit: async (data) => {
												await this.timeTracker.handleTimeModalOutput(data, project);
												// await this.timeTracker.stopSessions(
												// 	timestamp,
												// 	project
												// );
												void this.updateTimeRows()
											}
										}).open();
									} else {
										new TimeModal(this.app, {
											mode: 'start',
											projectPath: project.file.path,
											onSubmit: async (data) => {
												await this.timeTracker.handleTimeModalOutput(data, project);
												// await this.timeTracker.startProjectSession(
												// 	project,
												// 	timestamp
												// );
												void this.updateTimeRows()
											}
										}).open();
									}
								});
						});

						menu.addItem((item) => {
							item.setTitle("Add session")
								.onClick(async () => {
									new TimeModal(this.app, {
										mode: 'add',
										projectPath: project.file.path,
										onSubmit: async (data) => {
											await this.timeTracker.handleTimeModalOutput(data, project);
											// await this.timeTracker.addCompleteSession(
											// 	project,
											// 	startTimestamp,
											// 	stopTimestamp
											// );
											void this.updateTimeRows()
										}
									}).open();
								});
						});

						menu.showAtMouseEvent(event);
					})

				/*const button = new ButtonComponent(cell)
				.setButtonText(activeSession ? "Stop" : "Start")
				.setClass("dashboard")
				.onClick(async () => {
					if (activeSession) {
						await this.timeTracker.stopSessions(undefined, project)
					} else {
						await this.timeTracker.startProjectSession(project)
					}
					void this.updateTimeRows()
				})

				button.buttonEl.addEventListener("contextmenu", (event) => {
					event.preventDefault();

					// right-click menu
					const menu = new Menu();

					menu.addItem((item) => {
						item.setTitle(activeSession ? "Stop at" : "Start at")
							.onClick(async () => {
								if (activeSession) {
									new TimeModal(this.app, {
										mode: 'stop',
										session: {
											projectName: project.name,
											startTime: activeSession.start
										},
										onSubmit: async (timestamp: Date) => {
											await this.timeTracker.stopSessions(
												timestamp,
												project
											);
											void this.updateTimeRows()
										}
									}).open();
								} else {
									new TimeModal(this.app, {
										mode: 'start',
										projectPath: project.file.path,
										onSubmit: async (timestamp: Date) => {
											await this.timeTracker.startProjectSession(
												project,
												timestamp
											);
											void this.updateTimeRows()
										}
									}).open();
								}
							});
					});

					menu.addItem((item) => {
						item.setTitle("Add session")
							.onClick(async () => {
								new TimeModal(this.app, {
									mode: 'add',
									projectPath: project.file.path,
									onSubmit: async (startTimestamp: Date, stopTimestamp: Date) => {
										await this.timeTracker.addCompleteSession(
											project,
											startTimestamp,
											stopTimestamp
										);
										void this.updateTimeRows()
									}
								}).open();
							});
					});

					menu.showAtMouseEvent(event);
				})
				cell.title = `Right-click for more options`*/
				break;
			}

			case 'sessionOptions':
				new ButtonComponent(cell)
					.setButtonText(activeSession ? "Stop at" : "Start at")
					.setClass("button")
					.onClick(async () => {
						if (activeSession) {
							new TimeModal(this.app, {
								mode: 'stop',
								session: {
									projectName: project.name,
									startTime: activeSession.start
								},
								onSubmit: async (data) => {
									await this.timeTracker.handleTimeModalOutput(data, project);
									void this.updateTimeRows()
								}
							}).open();
						} else {
							new TimeModal(this.app, {
								mode: 'start',
								projectPath: project.file.path,
								onSubmit: async (data) => {
									await this.timeTracker.handleTimeModalOutput(data, project);
									void this.updateTimeRows()
								}
							}).open();
						}


					})

				break;

			case 'sessionAdd':
				new ButtonComponent(cell)
					.setButtonText("Add session")
					.setClass("button")
					.onClick(async () => {
						
							new TimeModal(this.app, {
								mode: 'add',
								projectPath: project.file.path,
								onSubmit: async (data) => {
									await this.timeTracker.handleTimeModalOutput(data, project);
									void this.updateTimeRows()
								}
							}).open();
						}


					)

				break;
			
		}
	}

	/*
	private renderTimeStopRowCell(
		cell: HTMLTableCellElement,
		field: TimeColumnField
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

	private renderTimeSummaryRowCell(
		cell: HTMLTableCellElement,
		field: TimeColumnField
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
			
			/*case 'sessionStart': {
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
				break;*/

			default:

				break;



		}
	}

	private compareProjects(
		a: ProjectInfo,
		b: ProjectInfo,
		field: ProjectColumnField
	): number {
		switch (field) {
			case "sessionStatus": {
				const statusA = this.activeSessionMap.get(a.file.path)?.projectPath ?? "";
				const statusB = this.activeSessionMap.get(b.file.path)?.projectPath ?? "";
				return statusA.localeCompare(statusB);
			}

			case "project": {
				const projectA = a.name ?? "";
				const projectB = b.name ?? "";
				return projectA.localeCompare(projectB);
			}

			case "primary": {
				const clientA = normalizeWikiLink(a.client);
				const clientB = normalizeWikiLink(b.client);
				return clientA.localeCompare(clientB);
			}

			default:
				// we list all the sortable fields here, and if the field isn't sortable return 0 which means the values are equivalent (for this comparison)
				return 0;

		}
	}

	private groupProjects(
		projects: ProjectInfo[]
	): ProjectGroup[] {
		if (this.groupBy === "none") {
			return [{
				key: "all",
				label: "",
				projects
			}];
		}
		const groups = new Map<string, ProjectInfo[]>();

		for (const project of projects) {
			const key = this.getGroupKey(project);

			if (!groups.has(key)) {
				groups.set(key, []);
			}

			groups.get(key)!.push(project);
		}

		// Get the group labels after the groups are assembled so you only have to get each group label once instead of per item
		return Array.from(groups.entries()).map(
			([key, projects]) => ({
				key,
				label: this.getGroupLabel(key),
				projects
			})
		);
	}

	private getGroupKey(
		project: ProjectInfo,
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
	}
}

