import {
	Editor,
	TFile
} from 'obsidian';


// General
export interface PriorityOption {
	value: number;
	label: string;
}

export const PRIORITIES: PriorityOption[] = [
	{ value: 0, label: "Unassigned" },
	{ value: 1, label: "Optional" },
	{ value: 2, label: "Low" },
	{ value: 3, label: "Medium" },
	{ value: 4, label: "High" },
	{ value: 5, label: "Urgent" },
]

export const PriorityOrder = new Map(
	PRIORITIES.map(priority => [
		priority.label,
		priority.value
	])
);


// Projects
export type ProjectStatus = "Active" | "Archived"


export interface ProjectContext {
	clients: string[] | null;
	collaborators: string[] | null;
}


export interface ProjectInfo {
	file: TFile;
	name: string;
	status: string;
	id?: string;
	client: string;
	targetHours?: TimeTarget;
}

export interface CreateProjectRequest {
	name: string;
	client: string;
	collaborators: string[];
}

export interface ProjectModalOptions {
	context: ProjectContext;
	onSubmit: (request: CreateProjectRequest) => Promise<void>;
}

// Issues
export interface IssueContext {
	tempTitle: string;
	selectedText: string;
	projectPaths: string[] | null;
	projectNames: string[] | null;
	sourceFile: TFile | null;
	line: number | null;
	editor?: Editor
}

export interface IssueAppendContext {
	tempTitle: string;
	selectedText: string;
	projectPaths: string[] | null;
	projectNames: string[] | null;
	sourceFile: TFile | null;
	line: number | null;
	editor?: Editor
}

export interface CreateIssueRequest {
	issue: IssueData;
	context: IssueContext;
}

export interface IssueModalOptions {
	context: IssueContext;
	projects: ProjectInfo[];
	priorities: PriorityOption[];
	onSubmit: (request: CreateIssueRequest) => Promise<void>;
}

export interface IssueSelectModalOptions {
	issueList: IssueItem[];
	onSubmit: (request: string) => Promise<void>;
}

export interface IssueData {
	// data required for creating an issue
	project: ProjectInfo;
	priority: number;
	title: string;
	description: string;
	sourceFile: TFile | null;
}

export interface IssueItem {
	// full data for an existing issue
	projectPath: string;
	priority: number;
	title: string;
	sourceFile: TFile | null;
	id: number;
	file: TFile;
	status: string;
	startDate: string;
}


export const ISSUE_STATUS_FILTERS = ["Open", "Closed", "All"] as const;
export type IssueStatusFilter = typeof ISSUE_STATUS_FILTERS[number];

export interface ProjectOption {
	path: string;
	name: string;
}



export type SortDirection = "asc" | "desc";


// export interface IssueData {
// 	project: ProjectInfo;
// 	priority: number;
// 	title: string;
// 	description: string;
// 	sourceFile: TFile;
// }

// export interface ProjectInfo {
// 	file: TFile;
// 	name: string;
// 	status: string;
// 	id?: string;
// 	client: string;
// }



// Time session
export type DateKey = string;
// for modal window
export type TimeModalOutput = | {
	mode: "start";
	projectPath: string,
	timestampStart: Date,
	noteText?: string
} | {
	mode: "stop";
	projectPath: string,
	timestampStop: Date,
	noteText?: string
} | {
	mode: "stopAll";
	timestampStop: Date,
	noteText?: string
} | {
	mode: "add";
	projectPath: string,
	timestampStart: Date,
	timestampStop: Date,
	noteText?: string
} | {
	mode: "edit";
	id: string,
	timestampStart: Date,
	timestampStop: Date | null,  // in case we're editing an unfinished session
	noteText?: string
}


export type SessionContext =
	{
	mode: "start";
	projectPath: string;
} | {
	mode: "stop";
	session: SessionData;
} | {
	mode: "stopAll";
	sessions: SessionData[];
} | {
	mode: "add";
	projectPath: string;
} | {
	mode: "edit";
	session: SessionData;
	}

export type TimeModalInputContext =
	{
		mode: "start";
		projectPath: string;
		projectName: string;
	} | {
		mode: "stop";
		session: SessionData;
		projectName: string,
	} | {
		mode: "stopAll";
		sessions: SessionData[];
		projectNames: string[]
	} | {
		mode: "add";
		projectPath: string;
		projectName: string;
	} | {
		mode: "edit";
		session: SessionData;
		projectName: string;
	}

export type SessionAction = SessionContext["mode"];



// For reading from the json file
export interface RawTimeSession {
	id: string;
	projectPath: string;
	start: string;
	end: string | null;  // null while session is active
	note?: string;
}

// more usable format for data read from json file
export interface SessionData {
	id: string;
	projectPath: string;
	start: Date;
	end: Date | null;  // null while session is active
	active: boolean;
	note?: string
}

export interface ActiveSessionDisplay {
	projectName: string,
	startTime: Date,
	note?: string
}

export interface TimeSummary {
	key: string;
	totalMinutes: number;
}

// specific interface for filtered sessions
export interface SummarySession {
	session: SessionData;
	startTime: Date;
	endTime: Date;
}

export interface PeriodicTimeSummary {
	days: DateKey[];
	projects: Map<string, Map<DateKey, number>>;
	clients: Map<string, Map<DateKey, number>>;
	totals: Map<DateKey, number>
}

// structure for holding current summarized values (totals for current day, week, and month): 
export type TimePeriod = "day" | "week" | "month";
export type TimeSummaryGroup = "project" | "client"

type TimeSummaryMaps = Record<
	TimeSummaryGroup,
	Map<string, number>
	>;

export type TimeSummaryStore = Record<
	TimePeriod,
	TimeSummaryMaps & {
		total: number
	}
	>;

export interface TimeTarget {
	hours: number,
	period: TimePeriod
}

export const SESSION_TIME_FILTERS = ["All", "Date range"] as const;
export type SessionStatusFilter = typeof SESSION_TIME_FILTERS[number];

// for weekly planning
export type WeeklyAllocation = Record<string, number>;
export type WeeklyTimePlans = Record<DateKey, WeeklyAllocation>;

export type NotificationType = "allocated" | "week" | "month"
export interface NotificationRecord {
	id: string;
	projectPath: string;
	type: NotificationType;
	periodKey: string;
	notifiedAt: string
}

export type MonthlyTimePlans = Record<string, number>;   // project target

// Todo
export interface TodoItem {
	id: number;
	name: string;
	notes?: string;
	dateAdded: string;
	priority: number;
	dueDate?: string;
	projectPath?: string;
	status: boolean;
	completedTS?: string;
}

export interface TodoData {
	name: string;
	notes?: string;
	priority: number;
	dueDate?: string;
	project: ProjectInfo | null;
}

export interface TodoContext {
	project?: ProjectInfo;
	tempTitle: string;
	projectPaths: string[] | null;
	// projectNames: string[] | null;
	sourceFile?: TFile;
	line: number | null;
	editor?: Editor
}
export type TodoModalOptions = CreateTodoModalOptions | EditTodoModalOptions
// export interface TodoModalOptions {
// 	context: TodoContext;
// 	projects: ProjectInfo[];
// 	priorities: PriorityOption[];
// 	onSubmit: (request: CreateTodoRequest) => Promise<void>;
// }

export interface CreateTodoRequest {
	todoInfo: TodoData;
	context: TodoContext;
}

export type TodoStatus = "open" | "complete";

export interface TodoItem {
	id: number;
	name: string;
	notes?: string;
	dateAdded: string;
	priority: number;
	dueDate?: string;
	projectPath?: string;
	status: boolean;
	completedTS?: string;
}

export interface TodoData {
	name: string;
	notes?: string;
	priority: number;
	dueDate?: string;
	project: ProjectInfo | null;
}

export interface TodoContext {
	project?: ProjectInfo;
	tempTitle: string;
	projectPaths: string[] | null;  // projectPaths is an array because a note can have multiple projects, so when creating a todo from selection we want to list all related projects as options
	// projectNames: string[] | null;
	sourceFile?: TFile;
	line: number | null;
	editor?: Editor
}

export interface CreateTodoModalOptions {
	mode: "create";
	context: TodoContext;
	projects: ProjectInfo[];
	priorities: PriorityOption[];
	onSubmit: (request: CreateTodoRequest) => Promise<void>;
}

export interface EditTodoModalOptions {
	mode: "edit";
	todo: TodoItem;
	projects: ProjectInfo[];
	priorities: PriorityOption[];
	onSubmit: (request: TodoItem) => Promise<void>;
}



export interface CreateTodoRequest {
	todoInfo: TodoData;
	context: TodoContext;
}

export interface EditTodoRequest {
	todo: TodoItem;
	context: TodoContext;
}

// export type TodoStatus = "open" | "complete";
export interface TodoGroup {
	key: string;
	label: string;
	todos: TodoItem[];
}

export const TODO_STATUS_FILTERS = ["Open", "Closed", "All"] as const;
export type TodoStatusFilter = typeof TODO_STATUS_FILTERS[number];



export type NoteType = "meeting" | "issue" | "project" | "other"

export interface NoteItem {
	file: TFile,
	title: string,
	project?: ProjectInfo[]  // not all notes have a project
	type: NoteType,
	topic?: string,
	dateModified?: Date,
	date?: Date,
	tags?: string[],
	people?: string[]
}

export interface ModalItem {
	text: string,
	type: "string" | "number" | "label",
}

export interface ModalContext {
	items: ModalItem[]
}

export interface CreateGenericModalOptions {
	context: ModalContext;
	onSubmit: (request: CreateModalRequest) => Promise<void>;
}

export interface CreateModalRequest {
	responses: string[]
}

export interface TimeAllocModalOptions {
	dateKey: DateKey;
	projects: ProjectInfo[];
	previousAlloc: WeeklyAllocation;
	onSubmit: (request: CreateAllocRequest) => Promise<void>;
}

export interface CreateAllocRequest {
	dateKey: DateKey;
	allocations: Record<string, number>;
}

// Workspaces
export interface WorkspacesData {
	workspaces: Record<string, SavedWorkspace>;
	active: string;
}

export interface SavedWorkspace {
	main: WorkspaceNode;
	left?: WorkspaceNode;
	right?: WorkspaceNode;
	"left-ribbon"?: {
		hiddenItems: Record<string, boolean>;
	}
	active?: string;
	mtime: string;
}

export interface WorkspaceNode {
	id: string;
	type: "split" | "tabs" | "leaf";
	children?: WorkspaceNode[];
	currentTab?: number;
	direction?: string;
	state?: {
		type: string;
		state: Record<string, unknown>;
		pinned?: boolean;
		icon?: string;
		title?: string;
	};
	pinned?: boolean;
}
