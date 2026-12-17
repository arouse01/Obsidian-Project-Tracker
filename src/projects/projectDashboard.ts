import {
    App,
    ButtonComponent,
    Component,
    Menu,
    TFile
} from 'obsidian';
import {
    PROJECT_DASHBOARD_VIEW_TYPE,
} from '@/utils/constants';
import { GenericModal } from '@/utils/genericModal';
import { IssueTracker } from '@/issues/issueTracker';
import { MyProjectManager } from '@/projects/projectManager';
import {
    PROJ_COLS,
    ProjectColumnField,
    ProjectGroup,
    ProjectGroupField,
    ProjectSort
} from '@/utils/tableConstants';
import {
    createTableColGroup,
    getGroupOptions,
    GroupPosition,
    sortItems,
    // ColSort,
    TableColumn,
    updateSortButtons
} from '@/utils/tableFunctions';
import { TimeModal } from '@/time/timeModal';
import { TimeSummaryTable } from '@/time/timeSummaryTable';
import { TimeTracker } from '@/time/timeTracker';
import { TodoManager } from '@/todos/todoTracker';
import {
    // CreateGenericModalOptions,
    CreateModalRequest,
    ModalContext,
    ProjectInfo,
    // ProjectStatus,
    // RawTimeSession,
    SessionData,
    TimeSummaryStore
} from '@/utils/types';
import {
    createFileSafely,
    createProgressWheel,
    createStatusIcon,
    formatDate,
    formatMinutesToDuration,
    getDateKey,
    getFrontmatterString,
    normalizeWikiLink
} from '@/utils/utils';
// import { ProjectSingleView } from '@/projects/projectView';
import { TrackerView } from '@/trackerView';
import { TimeAllocModal } from '../time/timeAllocModal';

/**
 * Contents of the Projects tab within trackerView
 */

const PROJECT_STATUS_FILTERS = ["Active", "All", "Archived"] as const;
type ProjectStatusFilter = typeof PROJECT_STATUS_FILTERS[number];

export class ProjectDashboardView extends Component {
	// private container: HTMLElement;

	private summaryTable!: TimeSummaryTable;
	// private projectMap = new Map<string, string>();

	private projectTableEl!: HTMLTableElement;
	private projectTableBodyEl!: HTMLTableSectionElement;
	private stopAllDiv!: HTMLDivElement;

	private filterBy: ProjectStatusFilter = "Active";  // to drive which projects are visible
	private groupBy: ProjectGroupField = "primary";
	private sortBy: ProjectSort[] = [
		{ field: "project", dir: "asc" }
	];

	private colOrder: ProjectColumnField[] = [
		"project",
		"sessionStatus",
		"primary",
		"hoursToday",
		"hoursWeek",
		"hoursMonth",
		"sessionStart",
		// "sessionOptions",
		"action"
	]

	private sortButtons = new Map<ProjectColumnField, ButtonComponent>();

	// private groupButtons = new Map<ProjectGroupField, ButtonComponent>();

	// private filterOptions = new Map<ProjectStatusFilter, ButtonComponent>();

	private activeSessionMap = new Map<string, SessionData>();

	private refreshInterval: number | null = null;

	// private dayTimeSumByPath = new Map<string, TimeSummary>
	// private dayTimeSumByClient = new Map<string, TimeSummary>
	// private weekTimeSumByPath = new Map<string, TimeSummary>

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
	// private dayTimeByPath = new Map<string, number>
	// private dayTimeByClient = new Map<string, number>
	// private weekTimeByPath = new Map<string, number> 
	// private weekTimeByClient = new Map<string, number>
	// private monthTimeByPath = new Map<string, number>
	// private monthTimeByClient = new Map<string, number> 

	// private dayStart = window.moment()
	// 	.startOf("day")
	// 	.toDate();
	// private dayEnd = window.moment()
	// 	.endOf("day")
	// 	.toDate();
	// private daySummaryTotals!: TimeSummary[];
	// private singleProjectDashboard: ProjectSingleView | undefined

	private collapsedGroups = new Set<string>();  // which groups are collapsed in the table

	constructor(
		private container: HTMLElement,
		private trackerView: TrackerView,
		private app: App,
		private timeTracker: TimeTracker,
		private projectManager: MyProjectManager,
		private issueTracker: IssueTracker,
		private todoManager: TodoManager
	) {
		super();
		this.container = container
	}

	getViewType(): string {
		return PROJECT_DASHBOARD_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Project dashboard";
	}

	getIcon(): string {
		return 'folder-open-dot';
	}

	// setSingleProjectView(viewer: ProjectSingleView) {
	// 	this.singleProjectDashboard = viewer
	// }

	onload(): void {
		this.registerEvent(
			this.timeTracker.on("time-tracker-updated", () => {
				void this.updateProjectTableRows()
			})
		);
		this.registerEvent(
			this.timeTracker.on("time-allocations-updated", () => {
				// when a session is started, stopped, or a whole one is added
				void this.updateProjectTableRows()
			})
		);
		void this.initialize()

		this.refreshInterval = window.setInterval(() => {
			void this.updateProjectTableRows();
		}, 60000);

	}

	private async initialize(): Promise<void> {
		await this.updateSummaryVars();
		await this.buildDashboard();
		await this.updateProjectTableRows();
	}

	async onClose(): Promise<void> {
		if (this.refreshInterval !== null) {
			window.clearInterval(this.refreshInterval);
			this.refreshInterval = null;
		}
	}

	private async buildDashboard() {

		this.container.addClass("project-section")

		const dashboardContainer = this.container.createDiv({ cls: "dashboard small table-scroll-area" })

		const projectSection = dashboardContainer.createDiv({ cls: "project-section project-dashboard small" })
		const buttonSection = projectSection.createDiv({ cls: "dashboard font-size-12 text-centered" });

		new ButtonComponent(buttonSection)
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


		const controlSection = projectSection.createDiv({ cls: 'project-controls control-col' });
		new ButtonComponent(controlSection)
			.setClass("underline")
			.setButtonText("Add new project...")
			.onClick(async () => {
				await this.addProject();
				await this.updateProjectTableRows();
			})
			.buttonEl.setCssStyles({ marginRight: "auto" })

		const centerSection = controlSection.createDiv({ cls: "center-content summary-controls" })

		this.createFilterControls(centerSection)
		this.createGroupingControls(centerSection)

		this.stopAllDiv = controlSection.createDiv({ cls: "summary-controls" })
		this.stopAllDiv.createDiv({ text: "Active sessions: ", cls: "font-size-12" })
		// this.stopAllDiv.setCssStyles({ fontSize: "small" })
		new ButtonComponent(this.stopAllDiv)
			.setButtonText("Stop all")
			.setClass("font-size-12")
			.onClick(async () => {
				await this.timeTracker.stopSessions()
			})
			// .buttonEl.setCssStyles({ fontSize: "small" })
		new ButtonComponent(this.stopAllDiv)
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
					onSubmit: async data => this.timeTracker.handleTimeModalOutput(data)
				}).open();

			})
			// .buttonEl.setCssStyles({ fontSize: "small" })
	

		
		const projectTableSection = projectSection.createDiv({ cls: 'project-section project-dashboard small dashboard' });


		this.projectTableEl = projectTableSection.createEl('table', {cls: "dashboard-table table-wrapper"});
		// this.projectTableEl.addClass("dashboard-table")
		const columns = this.getVisibleCols();
		createTableColGroup(this.projectTableEl, columns);
		this.createProjectTableHeaders(this.projectTableEl, columns);

		this.projectTableBodyEl = this.projectTableEl.createEl('tbody')

		// Summary table below the main one
		const summarySection = dashboardContainer.createDiv({ cls: "project-section project-dashboard small" });
		summarySection.createEl("h1", {
			text: "Statistics", attr: {style: "margin-bottom: 0"}
		});
		const summaryTableDiv = summarySection.createDiv({ cls: 'project-section project-dashboard small dashboard' });
		// summarySection.addClass('project-dashboard')
		// summarySection.addClass('small')
		this.summaryTable = new TimeSummaryTable(
			this.timeTracker,
			this.projectManager,
			summaryTableDiv,
			{
				period: "week",
				offset: 0,
				summaryFormat: "full"
			}
		)
		// this.summaryTable = new TimeSummaryTable(this.timeTracker, this.projectManager, summarySection, "week", 0)
	}

	private createFilterControls(section: HTMLElement) {
		const filterSection = section.createDiv({ cls: 'summary-controls' });
		// filterSection.addClass("control-row")
		filterSection.createEl("label", { text: 'Show only:' })
		const filterSelect = filterSection.createEl('select', {
			cls: 'dropdown-new'
		});
		for (const filter of PROJECT_STATUS_FILTERS) {
			filterSelect.createEl('option', {
				value: filter, //'project',
				text: filter
			});
		}
		filterSelect.value = this.filterBy;
		filterSelect.addEventListener("change", () => {
			const value = filterSelect.value;
			// if ((PROJECT_STATUS_FILTERS as readonly string[]).includes(value)) {
			this.filterBy = value as ProjectStatusFilter;
			void this.rebuildProjectTable();
			// }

		});
		/*// const filterSection = section.createDiv({ cls: 'center-content' });
		const filterDiv = section.createDiv({ "cls": "summary-controls" })
		filterDiv.createEl("label", { text: 'Show only:' })

		for (const filter of ISSUE_STATUS_FILTERS) {
			const button = new ButtonComponent(filterDiv)

				.setButtonText(filter)
				.onClick(async () => {
					// const value = filterSelect.value;
					this.filterBy = filter;
					await this.rebuildIssueTable();

				});
			// button.setClass("project-controls")

			this.filterButtons.set(filter, button);
		}*/
	}

	private createGroupingControls(section: HTMLElement) {
		const groupingSection = section.createDiv({ cls: 'summary-controls right-align' });

		groupingSection.createEl("label", { text: 'Group by:' })
		const groupSelect = groupingSection.createEl('select', {
			cls: 'dropdown-new'
		});
		for (const group of getGroupOptions(PROJ_COLS)) {
			groupSelect.createEl('option', {
				value: group.value, //'project',
				text: group.label
			});
		}
		groupSelect.value = this.groupBy;
		groupSelect.addEventListener("change", () => {
			this.groupBy = groupSelect.value as ProjectGroupField;
			this.collapsedGroups.clear();
			void this.rebuildProjectTable();

		});

		/*// const groupingSection = section.createDiv({ cls: 'center-content' })
		const groupingDiv = section.createDiv({ "cls": "summary-controls" })
		groupingDiv.createEl("label", { text: 'Group by:' })
		// Create grouping buttons 
		for (const group of getGroupOptions(ISSUE_COLS)) {
			const button = new ButtonComponent(groupingDiv)
				.setButtonText(group.label)
				.onClick(async () => {
					this.groupBy = group.value;
					this.collapsedGroups.clear();
					await this.rebuildIssueTable();
				});
			// button.setClass("project-controls")

			this.groupButtons.set(group.value, button);
		}*/
	}

	async updateProjectTableRows(): Promise<void> {
		// specifically for updating the rows without touching the headers
		await this.summaryTable.updateSummaryRows();
		await this.updateSummaryVars();
		if (this.projectTableBodyEl) {
			const newBody = createEl('tbody');
			await this.buildProjectTableBody(newBody);
			this.projectTableBodyEl.replaceWith(newBody);
			this.projectTableBodyEl = newBody;
		}

		const activeSessions = await this.timeTracker.getActiveSessions()
		this.stopAllDiv.toggleVisibility(activeSessions.length > 0)
	}

	async rebuildProjectTable(): Promise<void> {
		const newTable = createEl('table', { cls: "dashboard-table table-wrapper" })
		// newTable.addClass("dashboard-table")
		const columns = this.getVisibleCols();
		createTableColGroup(newTable, columns);
		this.createProjectTableHeaders(newTable, columns);
		const newBody = newTable.createEl('tbody')
		await this.buildProjectTableBody(newBody);


		this.projectTableEl.replaceWith(newTable);
		this.projectTableEl = newTable;
		this.projectTableBodyEl = newBody;
	}

	

	private createProjectTableHeaders(
		table: HTMLTableElement,
		columns: Array<[ProjectColumnField, TableColumn]>
	): void {
		const thead = table.createEl('thead');
		const headerRow1 = thead.createEl('tr');

		const colGroups = new Map<string, TableColumn[]>();

		for (const [, column] of this.getVisibleCols()) {
			const colGroup = column.tableGroup ?? "";

			if (!colGroups.has(colGroup)) {
				colGroups.set(colGroup, []);
			}

			colGroups.get(colGroup)!.push(column);
		}
		for (const [colGroupName, colGroupColumns] of colGroups) {
			const cell = headerRow1.createEl("th");
			cell.colSpan = colGroupColumns.length;
			cell.setText(colGroupName);
			
		}
		

		const row = thead.createEl('tr');

		for (const [field, column] of columns) {
			const header = row.createEl('th');

			// header.setText(column.label)
			if (!column.centered) {
				header.addClass("left-align")
			}


			if (column.sortable) {
				const button = new ButtonComponent(header)
					.setClass("dashboard")
					.onClick(async () => {
						// group is collapsed, uncollapse it
						this.updateSort(field);
						await this.updateProjectTableRows();
					});
				this.sortButtons.set(field, button);
			} else {
				header.setText(column.label)
			}
		}

		// this.projectTableBodyEl = this.projectTableEl.createEl('tbody');

		updateSortButtons(this.sortButtons, this.sortBy, PROJ_COLS);
	}

	async buildProjectTableBody(tableBody: HTMLTableSectionElement): Promise<void> {
		// update the body of the table only and return the updated table for actual loading into the ui
		// this.updateGroupByButtons(this.groupButtons);
		// this.updateFilterButtons(this.filterOptions)
		
		let projects: ProjectInfo[];
		if (this.filterBy === "Active") {
			projects = this.projectManager.getActiveProjects();
		} else if (this.filterBy === "Archived") {
			projects = this.projectManager.getArchivedProjects();
		} else {
			projects = this.projectManager.getProjects();
		} 

		

		// this.projectMap = new Map(
		// 	projects.map(project => [project.file.path, project.name])
		// );

		projects = sortItems(
			projects,
			this.sortBy,
			(a, b, field) => this.compareProjects(a, b, field)
		)

		const groups = this.groupProjects(projects)

		// const newTable = createEl('table')
		// this.createTodoTableHeaders(targetTable);

		for (const group of groups) {

			if (this.groupBy !== 'none') {

				if (this.collapsedGroups.has(group.key)) {
					this.renderCollapsedGroupRow(tableBody, group);
					continue;  // skip adding rows if the group is collapsed
				}
			}

			for (const [index, project] of group.projects.entries()) {
				let groupPos: GroupPosition = null;
				if (this.groupBy !== 'none') {
					if (index === 0) {
						groupPos = "first";
					} else if (index === group.projects.length - 1) {
						groupPos = "last"
					} else {
						groupPos = "middle"
					}
				}
				
				this.createProjectRow(
					tableBody,
					project,
					groupPos
				);
			}
		}

		// const activeSessions = await this.timeTracker.getActiveSessions();
		this.createSummaryRow(tableBody)

		
		// if (activeSessions.length > 0) {
		// 	this.createStopRow(tableBody)
		// }
		// this.createNewProjectRow(tableBody)
	}

	private createSummaryRow(
		target: HTMLTableSectionElement,
		// hasActiveSessions: boolean
	) {
		const row = target.createEl('tr');

		for (const [field,] of this.getVisibleCols()) {
			const cell = row.createEl("td", { cls: 'summary-row' });
			this.renderTimeSummaryRowCell(cell, field);
		}

	}

	private renderTimeSummaryRowCell(
		cell: HTMLTableCellElement,
		field: ProjectColumnField,
		// hasActiveSessions: boolean
	): void {

		// cell.addClass('summary-row')

		switch (field) {
			case "project":
				{
					if (this.groupBy === "none") {
						cell.setText("Total")
						cell.addClass("left-align")
					}
					break;
				}
			case "primary":
				{
					if (this.groupBy === "primary") {
						cell.setText("Total")
						cell.addClass("left-align")
					}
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

			case "hoursMonth":
				{
					const monthTimeSum = this.timeSummaries.month.total ?? 0;
					const monthTimeText = formatMinutesToDuration(monthTimeSum);
					cell.setText(monthTimeText);

					break;
				}

			default:
				break;

		}
	}


	// private updateGroupByButtons(groupButtonMap: Map<ProjectGroupField, ButtonComponent>): void {
	// 	for (const [field, button] of groupButtonMap) {
	// 		button.buttonEl.toggleClass(
	// 			"button-selected",
	// 			this.groupBy === field
	// 		)
	// 	}
	// }

	// private updateFilterButtons(filterButtonMap: Map<ProjectStatusFilter, ButtonComponent>): void {
	// 	for (const [filter, button] of filterButtonMap) {
	// 		button.buttonEl.toggleClass(
	// 			"button-selected",
	// 			this.filterBy === filter
	// 		)
	// 	}
	// }

	private updateSort(field: ProjectColumnField) {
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


		updateSortButtons(this.sortButtons, this.sortBy, PROJ_COLS);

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

	private renderCollapsedGroupRow(target: HTMLTableSectionElement, group: ProjectGroup) {
		const groupRow = target.createEl('tr', {cls: "first group-row"});

		for (const [field,] of this.getVisibleCols()) {

			const cell = groupRow.createEl("td");
			
			this.renderCollapsedGroupCell(cell, field, group);
		}
	}

	private createProjectRow(
		target: HTMLTableSectionElement,
		project: ProjectInfo,
		groupPos: GroupPosition = null,
	) {
		const row = target.createEl('tr');
		if (groupPos === "first") {
			row.addClass("first")
		}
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
		for (const [field, ] of this.getVisibleCols()) {

			const cell = row.createEl("td");

			this.renderCell(cell, field, project, groupPos);
		}
		
	}

	// private createStopRow(target: HTMLTableSectionElement) {
	// 	const row = target.createEl('tr', {cls: "summary-row"});
	// 	row.addClass('summary-row')
	// 	for (const [field,] of this.getVisibleCols()) {
	// 		const cell = row.createEl("td", { cls: "group-row" });
	// 		this.renderStopRowCell(cell, field);
	// 	}
	// }

	private getVisibleCols(): Array<
		[ProjectColumnField, TableColumn]
	> {
		switch (this.groupBy) {
			// case 'project':
			// 	this.colOrder = [
			// 		"sessionStatus",
			// 		"project",
			// 		"primary",
			// 		"hoursToday",
			// 		"hoursWeek",
			// 		"sessionStart",
			// 		"sessionOptions",
			// 		"action",
			// 	]
			// 	break;
			case 'primary':
				this.colOrder = [
					"collapse",
					"primary",
					"sessionStatus",
					"project",
					"weekProgress",
					"monthProgress",
					"hoursToday",
					"hoursWeek",
					"hoursMonth",
					"sessionStart",
					"action",

				]
				break;
			case 'none':
				this.colOrder = [
					"sessionStatus",
					"project",
					"primary",
					"weekProgress",
					"monthProgress",
					"hoursToday",
					"hoursWeek",
					"hoursMonth",
					"sessionStart",
					"action"
				]
				break;
		}
		return this.colOrder.map(field => [
			field,
			PROJ_COLS[field]
		])

	}

	private async updateSummaryVars() {
		const activeSessions = await this.timeTracker.getActiveSessions();
		this.activeSessionMap = new Map(
			activeSessions.map(session => [session.projectPath, session])
		);

		this.timeSummaries = await this.timeTracker.getCurrentTimeSummaries();
		

	}
	
	
	async toggleGroupCollapse(open: boolean) {
		if (open) {
			this.collapsedGroups.clear();
		} else {
			let projects: ProjectInfo[];
			if (this.filterBy === "Active") {
				projects = this.projectManager.getActiveProjects();
			} else if (this.filterBy === "Archived") {
				projects = this.projectManager.getArchivedProjects();
			} else {
				projects = this.projectManager.getProjects();
			}
			const groups = this.groupProjects(projects)
			for (const group of groups) {
				this.collapsedGroups.add(group.key);
			}
		}
	}

	async createMeeting(
		project: ProjectInfo
	): Promise<void> {
		let newFile: TFile;

		const currDate = formatDate();
		const projectName = project.name;
		const meetingTitle = `${currDate} ${projectName} Meeting`

		const filename = `${meetingTitle}`
		const path = `Meeting Notes/${filename}.md`
		const creationTS = formatDate(undefined, "datetime_long");
		const content =
			`---
project: "[[${projectName}]]"
topic: 
date: "${creationTS}"
people:
  - 
type: meeting
tags:
  - meeting
---
# ${filename}

`;

		newFile = await createFileSafely(this.app.vault, path, content);

		await this.app.workspace.getLeaf(false).openFile(newFile);

	}

	async addProject(): Promise<void> {
		await this.projectManager.addNewProject()

	}

	/*
	Responsible for setting a given cell with its appropriate value given the record it's on and the column
	*/
	private renderCell(
		cell: HTMLTableCellElement,
		field: ProjectColumnField,
		project: ProjectInfo,
		groupPos: GroupPosition
	): void {
		const activeSession = this.activeSessionMap.get(project.file.path);

		switch (field) {
			case "collapse":
				{
					cell.addClass("group-member")
					switch (groupPos) {
						case "first":
							{
								cell.addClass("first")
								new ButtonComponent(cell)
									// .setIcon(`list-chevrons-down-up`)
									.setButtonText("⊟")
									// .setClass("first")
									.onClick(async () => {
										// group isn't collapsed, collapse it
										const groupKey = this.getGroupKey(project)
										this.collapsedGroups.add(groupKey);
										await this.updateProjectTableRows();
									});
								// const wrapper = cell.createDiv({ cls: "group-tree-wrapper" })
								// wrapper.createSpan({ cls: "group-tree-line-first" })
								break;
							}
						case "middle":
							{
								const wrapper = cell.createDiv({ cls: "group-tree-wrapper" })
								wrapper.createSpan({ cls: "group-tree-line" })
								wrapper.createSpan({ cls: "group-tree-branch" })
								// cell.createDiv({ cls: "group-tree-line" })
								// 	.setText("├")
								// cell.addClass("group-tree-line")
								// cell.setText("|");
								// cell.addClass("group-member");
								break;
							}
						case "last":
							{
								const wrapper = cell.createDiv({ cls: "group-tree-wrapper" })
								wrapper.createSpan({ cls: "group-tree-line-last" })
								wrapper.createSpan({ cls: "group-tree-branch" })
								// wrapper.createDiv({ cls: "group-tree-line" })
									// .setText("└");
								// cell.addClass("group-member");
								break;
							}
						default:
							break;
					}
					
					break;
				}

			case "sessionStatus":
				{
					cell.addClass("time-progress-cell" )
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
					cell.addClass("cell-no-pad")
					const cellDiv = cell.createDiv()
					cellDiv.addClass("time-progress-cell")
					const progressDiv = cellDiv.createDiv({ cls: "active-indicator" })
					// progressDiv.addClass("center-align")
					let targetMinutes: number
					try {
						targetMinutes = (this.timeTracker.currWeekAllocations[project.file.path] ?? 0) * 60
					} catch {
						targetMinutes = 0
					}

					if (targetMinutes > 0) {
						
						const weekMinutes = this.timeSummaries.week.project.get(project.file.path) ?? 0;
						// const targetMinutes = (this.timeTracker.currWeekAllocations[project.file.path] ?? 0) * 60
						const timePercent = weekMinutes / targetMinutes
						const span = progressDiv.createSpan();  //⏲
						span.appendChild(createProgressWheel(timePercent))

						const currHours = formatMinutesToDuration(weekMinutes, "hours")
						const targetHours = formatMinutesToDuration(targetMinutes, "hours")
						
						
						
						const textDiv = cellDiv.createDiv({ cls: "font-size-10" })
						textDiv.appendText(`${currHours}/`)
						textDiv.createEl('wbr')
						textDiv.appendText(`${targetHours}h`)
						const targetText = `${currHours}/${targetHours}h`
						const percent = Math.round(timePercent * 100)
						cellDiv.title = `${targetText} (${percent}%)`
					}
					cellDiv.addEventListener("contextmenu", (event) => {
						event.preventDefault();

						// right-click menu
						const menu = new Menu();

						menu.addItem((item) => {
							item.setTitle("Update weekly target")
								.onClick(async () => {
									const context: ModalContext = {
										items: [
											{
												type: "number",
												text: "Target weekly hours"
											}
										]
									} 
									new GenericModal(this.app, {
										context: context,
										onSubmit: async (responses: CreateModalRequest) => {
											const newTarget = responses.responses[0]
											if (newTarget) {
												await this.timeTracker.updateWeeklyAllocation(project, Number(newTarget))
												void this.updateProjectTableRows()
											}
											
										}
									}).open();
									
										
								});
						});

						

						menu.showAtMouseEvent(event);
					})
					break
				}

			case "monthProgress":
				{
					cell.addClass("cell-no-pad")
					const cellDiv = cell.createDiv()
					cellDiv.addClass("time-progress-cell")
					const progressDiv = cellDiv.createDiv({ cls: "active-indicator" })
					// progressDiv.addClass("center-align")
					let targetMinutes: number
					try {
						targetMinutes = (this.timeTracker.monthlyTimePlans[project.file.path] ?? 0) * 60
					} catch {
						targetMinutes = 0
					}
					
					
					if (targetMinutes > 0) {

						const monthMinutes = this.timeSummaries.month.project.get(project.file.path) ?? 0;
						// const targetMinutes = (this.timeTracker.currWeekAllocations[project.file.path] ?? 0) * 60
						const timePercent = monthMinutes / targetMinutes
						const span = progressDiv.createSpan();  //⏲
						span.appendChild(createProgressWheel(timePercent))

						const currHours = formatMinutesToDuration(monthMinutes, "hours")
						const targetHours = formatMinutesToDuration(targetMinutes, "hours")

						const textDiv = cellDiv.createDiv({ cls: "font-size-10" })
						textDiv.appendText(`${currHours}/`)
						textDiv.createEl('wbr')
						textDiv.appendText(`${targetHours}h`)
						const targetText = `${currHours}/${targetHours}h`
						const percent = Math.round(timePercent * 100)
						cellDiv.title = `${targetText} (${percent}%)`
					}
					
					break
				}
			case "project":
				{  // curly braces needed to avoid warning about "unexpected lexical declaration" because we're defining a const
					cell.addClass("left-align")
					new ButtonComponent(cell)
						.setButtonText(project.name)
						.setClass("left-align")
						.onClick(async (event) => {
							event.preventDefault();
							await this.trackerView.goToProjectView(project.file.path)
							// void this.trackerView.switchTab("Single Project");
							// await this.singleProjectDashboard?.changeSelectedProject(project.file.path)
							// const existingLeaf = this.app.workspace.getLeavesOfType(
							// 	"markdown"
							// ).find(leaf => {
							// 	const view = leaf.view;
							// 	return view.getState().file === project.file.path;
							// });

							// if (existingLeaf) {
							// 	void this.app.workspace.revealLeaf(existingLeaf);
							// } else {
							// 	void this.app.workspace.getLeaf(false).openFile(project.file);
							// }

						});
					
					break;
				}

			case "primary":
				{
					// if (groupPos === "first") {
						cell.addClass("left-align")
						const groupKey = this.getGroupKey(project)
						new ButtonComponent(cell)
							.setButtonText(`${this.getGroupLabel(groupKey)}`)
							.setClass("left-align")
							.onClick(async () => {
								// group isn't collapsed, collapse it
								
								this.collapsedGroups.add(groupKey);
								await this.updateProjectTableRows();
							});

					// }
					if (this.groupBy !== field) {
						const file = this.app.vault.getAbstractFileByPath(project.file.path);
						let client: string = '';
						if (file instanceof TFile) {
							client = getFrontmatterString(this.app.metadataCache, file, "Primary").replace(/^\[\[|\]\]$/g, "")
						 }
						cell.setText(client);
					}
					break;
				}

			case "hoursToday":
				{
					const dailyTimeSum = this.timeSummaries.day.project.get(project.file.path) ?? 0;
					const dailyTimeText = formatMinutesToDuration(dailyTimeSum);
					cell.setText(dailyTimeText);
					break;
				}

			case 'hoursWeek':
				{
					const weekTimeSum = this.timeSummaries.week.project.get(project.file.path) ?? 0;
					const weekTimeText = formatMinutesToDuration(weekTimeSum);
					cell.setText(weekTimeText);
					break;
				}

			case 'hoursMonth':
				{
					const monthTimeSum = this.timeSummaries.month.project.get(project.file.path) ?? 0;
					const monthTimeText = formatMinutesToDuration(monthTimeSum);
					cell.setText(monthTimeText);
					break;
				}

			case 'sessionStart': {
				const cellDiv = cell.createDiv({cls: "centered-cell"})
				const button = new ButtonComponent(cellDiv)
					.setButtonText(activeSession ? "Stop" : "Start")
					.setClass("dashboard")
					.onClick(async () => {
						if (activeSession) {
							await this.timeTracker.stopSessions(undefined, project )
						} else {
							await this.timeTracker.startProjectSession(project)
						}
						void this.updateProjectTableRows()
					})
				// right-click menu
				button.buttonEl.addEventListener("contextmenu", (event) => {
					event.preventDefault();
					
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
										onSubmit: async data => {
											await this.timeTracker.handleTimeModalOutput(data, project)
											// await this.timeTracker.stopSessions(
											// 	data.timestamp,
											// 	project,
											// 	data.noteText
											// );
											void this.updateProjectTableRows()
										}
									}).open();
								} else {
									new TimeModal(this.app, {
										mode: 'start',
										projectPath: project.file.path,
										onSubmit: async (data) => {
											await this.timeTracker.handleTimeModalOutput(data, project)
											// await this.timeTracker.startProjectSession(
											// 	project,
											// 	data.timestamp,
											// 	undefined,
											// 	data.noteText
											// );
											void this.updateProjectTableRows()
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
										await this.timeTracker.handleTimeModalOutput(data, project)
										// await this.timeTracker.addCompleteSession(
										// 	project,
										// 	startTimestamp,
										// 	stopTimestamp,
										// 	noteText
										// );
										void this.updateProjectTableRows()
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
									void this.updateProjectTableRows()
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
												await this.timeTracker.handleTimeModalOutput(data, project)
												// await this.timeTracker.stopSessions(
												// 	timestamp,
												// 	project,
												// 	noteText
												// );
												void this.updateProjectTableRows()
											}
										}).open();
									} else {
										new TimeModal(this.app, {
											mode: 'start',
											projectPath: project.file.path,
											onSubmit: async (data) => {
												await this.timeTracker.handleTimeModalOutput(data, project)
												// await this.timeTracker.startProjectSession(
												// 	project,
												// 	timestamp,
												// 	undefined,
												// 	noteText
												// );
												void this.updateProjectTableRows()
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
											void this.updateProjectTableRows()
										}
									}).open();
								});
						});

						menu.showAtMouseEvent(event);
					})
				break;
			}

			case 'sessionOptions':
				{
					/*const cellDiv = cell.createDiv({ cls: "centered-cell" })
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
									void this.updateProjectTableRows()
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
											onSubmit: async (timestamp: Date) => {
												await this.timeTracker.stopSessions(
													timestamp,
													project
												);
												void this.updateProjectTableRows()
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
												void this.updateProjectTableRows()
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
											void this.updateProjectTableRows()
										}
									}).open();
								});
						});

						menu.showAtMouseEvent(event);
					})
*/
					break;
				}

			case "action":
				{
					const buttonDiv = cell.createDiv({cls: "centered-cell"})
					new ButtonComponent(buttonDiv)
						.setIcon("plus-circle")
						.setClass("dashboard")
						.onClick(async (event: MouseEvent) => {

							const menu = new Menu();

							menu.addItem((item) => {
								item.setTitle("New meeting")
									.onClick(async () => {
										await this.createMeeting(project)
									});
							});

							menu.addItem((item) => {
								item.setTitle("New issue")
									.onClick(async () => {
										await this.issueTracker.createNewIssue(project);
									});
							});

							menu.addItem((item) => {
								item.setTitle("New todo")
									.onClick(async () => {
										await this.todoManager.startTodoItem(project);
									});
							});
							menu.showAtMouseEvent(event);
						})

					break;
				}
			case "goto":
				{
					new ButtonComponent(cell)
						.setIcon("square-arrow-up-right")
						// .setButtonText("Action")
						.setClass("dashboard")
						.onClick(async (event: MouseEvent) => {

							const menu = new Menu();

							menu.addItem((item) => {
								item.setTitle("View todos")
									.onClick(async () => {
										// await this.createMeeting(project)
									});
							});

							menu.addItem((item) => {
								item.setTitle("View issues")
									.onClick(async () => {
										// await this.issueTracker.createProjectIssue(project);
									});
							});

							
							menu.showAtMouseEvent(event);
						})

					break;
				}
		}
	}

	private renderCollapsedGroupCell(
		cell: HTMLTableCellElement,
		field: ProjectColumnField,
		group: ProjectGroup
	): void {

		const activeCount = group.projects.filter(
			project => this.activeSessionMap.has(project.file.path)).length;

		switch (field) {
			case "collapse":
				{
					cell.addClass("group-member")
					cell.addClass("first")
					new ButtonComponent(cell)
						// .setIcon(`list-chevrons-down-up`)
						.setButtonText('⊞')
						// .setClass("first")
						.onClick(async () => {
							// group is collapsed, uncollapse it
							this.collapsedGroups.delete(group.key);
							await this.updateProjectTableRows();
						});
					break;
					
					/*new ButtonComponent(cell)
						// .setIcon(`list-chevrons-up-down`)
						
						.onClick(async () => {
							
						});
					break*/
				}
			case "sessionStatus":
				{
					

					if (activeCount === 0) {
						cell.setText("");
					} else {
						// some but not all projects active
						const indicator = cell.createDiv({ cls: "active-indicator" });
						indicator.createDiv({ cls: "blinky-circle-green" })
						const span = indicator.createSpan();  //⏲
						span.appendChild(createStatusIcon(true))
					}
					break;
				}

			case "project":
				{
					cell.addClass("left-align")
					const groupCount = group.projects.length
					cell.setText(`(${groupCount} projects)`);
					break;
				}
			case "primary":
				{
					/*
						Client is being displayed in the Project column because when grouping by client, the client column
						is not included. For the client value to be displayed, it has to get put in a column that IS present, 
						and we're not summarizing the project names so that column is empty anyway
					*/
					// cell.setText(group.label)
					cell.addClass("left-align")
					new ButtonComponent(cell)
						.setButtonText(`${group.label}`)
						.setClass("left-align")
						.onClick(async () => {
							// group is collapsed, uncollapse it
							this.collapsedGroups.delete(group.key);
							await this.updateProjectTableRows();
						});
					break

				}

			case "hoursToday":
				{
					const dailyTimeSum = this.timeSummaries.day.client.get(group.key) ?? 0;
					const dailyTimeText = formatMinutesToDuration(dailyTimeSum);
					cell.setText(dailyTimeText);
					cell.addClass("underline")

					break;
				}

			case 'hoursWeek':
				{
					const weekTimeSum = this.timeSummaries.week.client.get(group.key) ?? 0;
					const weekTimeText = formatMinutesToDuration(weekTimeSum);
					cell.setText(weekTimeText);
					cell.addClass("underline")
					break;
				}

			case 'hoursMonth':
				{
					const weekTimeSum = this.timeSummaries.month.client.get(group.key) ?? 0;
					const weekTimeText = formatMinutesToDuration(weekTimeSum);
					cell.setText(weekTimeText);
					cell.addClass("underline")
					break;
				}

			case 'sessionStart':
				break;

			case 'sessionOptions':
				break;

			case "action":
				break;

			

		}
	}

/*
	private renderStopRowCell(
		cell: HTMLTableCellElement,
		field: ProjectColumnField,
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
					.setButtonText("Stop all sessions")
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

			case 'sessionOptions':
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
							mode: 'stop',
							session: sessionDisplayInfo[0]!,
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

}

