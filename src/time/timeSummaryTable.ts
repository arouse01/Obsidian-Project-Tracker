import {
	ButtonComponent
} from 'obsidian';
import { TimeTracker } from '@/time/timeTracker';
import { MyProjectManager } from '@/projects/projectManager'
import {
	PeriodicTimeSummary,
	DateKey
} from '@/utils/types'
import {
	SummaryPeriod,
	getSummaryPeriod,
	SummaryGroup,
	SummaryColumn,
	SummaryFormat,
	createTableColGroup,
	TimeSummaryTableOptions
} from '@/utils/tableFunctions';
import {
	getDateKey,
	formatMinutesToDuration,
	dateKeyToDate
} from '@/utils/utils';


/**
 * Time table display class for summarizing hours over specified periods of time
 */

export class TimeSummaryTable {

	private summaryFormat: SummaryFormat;
	private summaryPeriod: SummaryPeriod;
	private periodOffset: number;
	private summaryGroup: SummaryGroup = "client";
	private selectedProjectPath: string | null;

	private container: HTMLDivElement;

	private summaryTableEl!: HTMLTableElement;
	private summaryTableBodyEl!: HTMLTableSectionElement;
	private rangeText!: HTMLElement;

	constructor(
		private timeTracker: TimeTracker,
		private projectManager: MyProjectManager,
		target: HTMLDivElement,
		options: TimeSummaryTableOptions = {},
		
	) {
		this.container = target;
		this.summaryPeriod = options.period ?? "week";
		this.periodOffset = options.offset ?? 0;
		this.summaryFormat = options.summaryFormat ?? "full";
		this.selectedProjectPath = options.selectedProject ?? null
		// this.tableContainer = target.createDiv();

		if (options.summaryFormat === "single") {
			this.summaryGroup = "project"
		}
		this.createControls();
		void this.createTable();
		void this.rebuildSummaryTable();
		// console.log("refreshAllocations from timeSummaryTable constructor")
		// void this.timeTracker.refreshAllocations()
	}

	
	private createControls() {
		this.container.addClass('dashboard')
		if (this.summaryFormat !== "sidebar") { 
			// in the sidebar we want a client summary only, since horizontal space is limited, and only values for today and current week
			const summaryControlsTop = this.container.createDiv({cls: 'summary-controls'});

			summaryControlsTop.createEl('label', {
				text: 'Summarize by:',
				attr: { for: 'period-selector' }
			});
			const periodSelect = summaryControlsTop.createEl('select', {
				cls: 'dropdown-new',
				attr: { id: 'period-selector' }
			});
			periodSelect.createEl('option', {
				value: 'week',
				text: "Week"
			});
			periodSelect.createEl('option', {
				value: 'year',
				text: "Month"
			});
			periodSelect.value = "week";

			periodSelect.addEventListener("change", () => {
				const value = periodSelect.value;

				if (value === "week" || value === "year") {
					this.summaryPeriod = value;
					void this.rebuildSummaryTable();
				}
			});
		

			const summaryControlsBottom = this.container.createDiv({cls: 'summary-controls'});
			new ButtonComponent(summaryControlsBottom)
				.setButtonText("⏴")
				// .setClass("arrow-button")
				.onClick(async () => {
					this.periodOffset--;
					await this.rebuildSummaryTable();
				});
			const { start, end } = getSummaryPeriod(this.periodOffset, this.summaryPeriod);

			let dateRangeText: string;
			if (this.summaryPeriod === "week") {
				dateRangeText = `${window.moment(start).format("MMM DD")} - ${window.moment(end).format("MMM DD")}`
			} else {
				dateRangeText = window.moment(start).format("MMMM YYYY")
			}
			this.rangeText = summaryControlsBottom.createSpan({
				text: dateRangeText,
				cls: "fixed-width-date-range"
			})

			new ButtonComponent(summaryControlsBottom)
				.setButtonText("⏵")
				// .setClass("arrow-button")
				.onClick(async () => {
					this.periodOffset++;
					await this.rebuildSummaryTable();
				})

			new ButtonComponent(summaryControlsBottom)
				.setButtonText("Now")
				.onClick(async () => {
					this.periodOffset = 0;
					await this.rebuildSummaryTable();
				})

			// select.style.width = "100%";

		}

	}

	private async createTable() {
		const sectionSummaryTableEl = this.container.createEl('section', {cls: 'project-dashboard'});

		if (!this.selectedProjectPath) {
			sectionSummaryTableEl.addClass('small')
		}

		this.summaryTableEl = sectionSummaryTableEl.createEl('table', {cls: 'dashboard-table text-centered'});

		const summaryData = await this.getSummaryData()
		const summaryCols = this.getSummaryColumns(summaryData);
		this.createSummaryTableColGroup(this.summaryTableEl, summaryCols);
		this.createSummaryHeaders(this.summaryTableEl, summaryData);
	}

	setProject(projectPath: string | null): void {
		this.selectedProjectPath = projectPath
	}

	async getSummaryData(): Promise<PeriodicTimeSummary> {

		let summaryTotals: PeriodicTimeSummary;

		if (this.summaryFormat === "sidebar") {
			// sidebar gets current day and week only, no historical data
			const start = new Date();
			start.setHours(0, 0, 0, 0)  // clear time
			start.setDate(start.getDate() - start.getDay())
			const end = new Date(start)
			end.setDate(end.getDate() + 7)
			summaryTotals = await this.timeTracker.getTimeSummary(start, end);
		} else {
			const { start, end } = getSummaryPeriod(this.periodOffset, this.summaryPeriod);
			summaryTotals = await this.timeTracker.getTimeSummary(start, end);
			if (this.summaryPeriod === "year") {
				summaryTotals = await this.timeTracker.getMonthlySummary(summaryTotals);
			}
		}
		if (this.summaryFormat === "single") {
			summaryTotals = await this._filterProjectSummary(summaryTotals)
		}
		return summaryTotals;
	}

	private async _filterProjectSummary(summaryData: PeriodicTimeSummary): Promise<PeriodicTimeSummary> {
		if (this.selectedProjectPath === null) {
			return summaryData
		}

		const projectDays = summaryData.projects.get(this.selectedProjectPath)

		return {
			days: summaryData.days,
			projects: projectDays === undefined
				? new Map<string, Map<string, number>>()
				: new Map([[this.selectedProjectPath, projectDays]]),
			clients: new Map(),
			totals: new Map()
		}
	}

	async rebuildSummaryTable(): Promise<void> {
		/*
			Get summary data first, then use it to build the summary table. 
			Works different from the project table because the columns that 
			appear are much more dependent on app state, which also affects 
			how the calculations work
		*/
		const summaryTotals = await this.getSummaryData();
		const { start, end } = getSummaryPeriod(this.periodOffset, this.summaryPeriod);

		let dateRangeText: string;

		const newTable = createEl('table');

		if (this.summaryPeriod === "year") {
			dateRangeText = window.moment(start).format("YYYY")
		} else {
			dateRangeText = `${window.moment(start).format("MMM DD")} - ${window.moment(end).format("MMM DD")}`
		}

		this.rangeText?.setText(dateRangeText);
		const summaryCols = this.getSummaryColumns(summaryTotals);
		createTableColGroup(newTable, summaryCols);
		this.createSummaryHeaders(newTable, summaryTotals);
		const newBody = newTable.createEl('tbody')
		await this.buildSummaryTableBody(newBody, summaryTotals);

		this.summaryTableEl.replaceWith(newTable);
		this.summaryTableEl = newTable;
		this.summaryTableBodyEl = newBody;
	}

	private getSummaryColumns(
		summaryTotals: PeriodicTimeSummary
	): SummaryColumn[] {
		let summaryCols: SummaryColumn[];
		const colWidth = this.selectedProjectPath ? "80px" : "60px";

		
		if (this.summaryFormat === "sidebar") {
			summaryCols = [
				{
					key: "group",
					label: "",
					minWidth: "120px",
					width: "220px",
					maxWidth: "500px"
				},
				{
					key: "dayTotal",
					label: "Today",
					width: "50px"
				},

				{
					key: "weekTotal",
					label: "Week",
					width: "50px"
				}
			]
		} else {
			if (this.summaryPeriod === "week") {
				summaryCols = [
					
					...summaryTotals.days.map(day => ({
						key: day,
						label: dateKeyToDate(day).toLocaleDateString("en-US", {
							weekday: "short",
							day: "2-digit"
						}),
						width: colWidth
					})),

					{
						key: "weekTotal",
						label: "Week Total",
						width: "100px"
					}
				]
			}
			else {
				summaryCols = [
					// {
					// 	key: "group",
					// 	label: "",
					// 	minWidth: "120px",
					// 	maxWidth: "500px"
					// },
					...summaryTotals.days.map(day => ({
						key: day,
						label: dateKeyToDate(day).toLocaleDateString("en-US", {
							month: "short"
						}),
						width: colWidth
					})),

					{
						key: "yearTotal",
						label: "Yearly Total",
						width: "100px"
					}
				]
			}
			if (this.summaryFormat !== "single") {
				summaryCols.unshift({
					key: "group",
					label: "",
					minWidth: "120px",
					width: "250px",
					maxWidth: "500px"
				})
			}
		}
		return summaryCols;
	}

	private createSummaryTableColGroup(
		table: HTMLTableElement,
		columns: SummaryColumn[]
	): void {
		const colGroup = table.createEl('colgroup');

		for (const column of columns) {
			const col = colGroup.createEl("col")
			if (column.width) {
				col.style.width = column.width;
			}
			if (column.minWidth) {
				col.style.minWidth = column.minWidth;
			}
			if (column.maxWidth) {
				col.style.maxWidth = column.maxWidth;
			}
		}

	}

	private createSummaryHeaders(
		table: HTMLTableElement,
		summaryData: PeriodicTimeSummary
	) {

		table.addClass('dashboard-table')
		const thead = table.createEl('thead');
		const headerRow = thead.createEl('tr');

		// create group column (grouping by project or client)
		if (this.summaryFormat !== "single") {
			// for single project we already know the project name so the cell is not needed
			const groupCell = headerRow.createEl('th');
			if (this.summaryFormat === "sidebar") {
				groupCell.setText("Primary")
			} else {
				const groupSelect = groupCell.createEl('select', {
					cls: 'dropdown-new'
				});
				groupSelect.createEl('option', {
					value: 'project',
					text: "Project"
				});
				groupSelect.createEl('option', {
					value: 'client',
					text: "Client"
				});
				groupSelect.value = this.summaryGroup;

				groupSelect.addEventListener("change", () => {
					const value = groupSelect.value;

					if (value === "project" || value === "client") {
						this.summaryGroup = value;
						void this.updateSummaryRows();
					}
				});
			}
		}
		// rest of columns
		if (this.summaryFormat === "sidebar") {
			headerRow.createEl('th', { text: "Today" });
			headerRow.createEl('th', { text: "Week" });
		} else {
			if (this.summaryPeriod === "year") {
				for (const day of summaryData.days) {
					const monthDate = dateKeyToDate(day)
					const headerCell = headerRow.createEl('th');
					headerCell.createDiv({
						text: monthDate.toLocaleDateString("en-US", { month: 'short' }),
						cls: "summary-col-header"
					})
					headerCell.createDiv({
						text: monthDate.toLocaleDateString("en-US", { year: 'numeric' }),
						cls: "summary-col-subheader"
					})
				}
				headerRow.createEl('th', { text: 'Total', cls: 'total-col' });

			} else {
				for (const day of summaryData.days) {
					const dayDate = dateKeyToDate(day)
					const headerCell = headerRow.createEl('th');
					headerCell.createDiv({
						text: dayDate.toLocaleDateString("en-US", { weekday: 'short' }),
						cls: "summary-col-header"
					})
					headerCell.createDiv({
						text: dayDate.toLocaleDateString("en-US", { day: '2-digit' }),
						cls: "summary-col-subheader"
					})
				}

				headerRow.createEl('th', { text: 'Total', cls: 'total-col' });


			}
		}
		this.summaryTableBodyEl = this.summaryTableEl.createEl('tbody');
	}

	async updateSummaryRows(): Promise<void> {
		// function for updating the rows without touching the headers

		// create temporary body for table, then fill it and swap for the current one instead of clearing the whole thing
		const newBody = createEl('tbody')
		const summaryData = await this.getSummaryData()
		await this.buildSummaryTableBody(newBody, summaryData);

		

		if (this.summaryTableBodyEl) {
			this.summaryTableBodyEl.replaceWith(newBody);
		}
		
		this.summaryTableBodyEl = newBody;
	}

	async buildSummaryTableBody(
		tbody: HTMLTableSectionElement,
		summaryData: PeriodicTimeSummary
	): Promise<void> {
		// build a separate updated summary table body into the provided HTMLTableSectionElement
		// built more directly into the table instead of using the approach seen in other dashboards
		let summary: Map<string, Map<DateKey, number>>
		if (this.summaryGroup === "client") {
			summary = summaryData.clients;
		}
		else {
			// groupName = this.projectManager.getProjectInfoByPath(key)?.name ?? "unknown";
			summary = summaryData.projects;
		}
		
		for (const [key, dailyMinutes] of summary) {
			const row = tbody.createEl('tr');

			if (this.summaryFormat !== "single") {
				// Project
				const groupCell = row.createEl("td")

				let groupName = "";
				if (this.summaryGroup === "client") {
					groupName = key;
				}
				else if (this.summaryGroup === "project") {
					groupName = this.projectManager.getProjectInfoByPath(key)?.name ?? "unknown";
				} else {
					groupName = "unknown"
				}
				groupCell.setText(groupName);
			}

			if (this.summaryFormat === "sidebar") {
				// const day = summaryData.days[0]
				const todayMinutes = dailyMinutes.get(getDateKey()) ?? 0;
				// runningTotal += minutes;
				const cell = row.createEl("td");
				cell.setText(formatMinutesToDuration(todayMinutes, "alt"))
				let weekTotal = 0;
				for (const [, minutes] of dailyMinutes) {
					weekTotal = weekTotal + minutes;
				}
				const totalCell = row.createEl("td");
				// totalCell.addClass("total-col")
				totalCell.setText(formatMinutesToDuration(weekTotal, "alt"))
			} else {
				let runningTotal = 0;
				for (const day of summaryData.days) {
					const minutes = dailyMinutes.get(day) ?? 0;
					runningTotal += minutes;
					const cell = row.createEl("td");
					cell.setText(formatMinutesToDuration(minutes, "alt"))

				}
				// Total column
				row.createEl("td", { text: formatMinutesToDuration(runningTotal, "alt"), cls: 'total-col' });

			}
		}
		if (this.summaryFormat !== "single") {
			await this._buildSummaryRow(tbody, summaryData.totals)
		}
		
	}

	private async _buildSummaryRow(
		tbody: HTMLTableSectionElement,
		totals: Map<string, number>	// summaryData: PeriodicTimeSummary
	): Promise<void> {
		const row = tbody.createEl('tr');
		// const totals = summaryData.totals
		
		row.createEl("td", { text: "Totals", cls: 'summary-row' });

		if (this.summaryFormat === "sidebar") {
			// const day = summaryData.days[0]
			const todayMinutes = totals.get(getDateKey()) ?? 0;
			// runningTotal += minutes;
			const cell = row.createEl("td", { cls: 'summary-row' });
			cell.setText(formatMinutesToDuration(todayMinutes, "alt"))
			let weekTotal = 0;
			for (const [, minutes] of totals) {
				weekTotal = weekTotal + minutes;
			}
			const totalCell = row.createEl("td", { cls: 'summary-row' });
			// totalCell.addClass("total-col")
			totalCell.setText(formatMinutesToDuration(weekTotal, "alt"))
		} else {
			let runningTotal = 0;
			for (const [, dailyMinutes] of totals) {

				// const minutes = dailyMinutes.get(day) ?? 0;
				runningTotal += dailyMinutes;
				const cell = row.createEl("td", { cls: 'summary-row' });
				cell.setText(formatMinutesToDuration(dailyMinutes, "alt"))

			}
			// Total column
			row.createEl("td", { text: formatMinutesToDuration(runningTotal, "alt"), cls: 'total-col summary-row' });
		}
	}


}

