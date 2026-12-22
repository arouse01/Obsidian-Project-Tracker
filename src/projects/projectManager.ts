import {
	App,
	TFile
} from 'obsidian';
import {
	formatDate,
	normalizeWikiLink,
	getFrontmatterString,
	getFrontmatterStringArray,
	getFrontmatterNumber,
	setFrontmatterValue,
	deleteFrontmatterValue,
	createFileSafely
} from '@/utils/utils';
import {
	ProjectInfo,
	CreateProjectRequest,
	ProjectContext,
	ProjectModalOptions,
	TimePeriod,
	TimeTarget
} from '@/utils/types';
import {
	ProjectModal
} from '@/projects/projectModal'
import {
	// GroupPosition,
	// SummaryPeriod,
	// getSummaryPeriod
} from '@/utils/tableFunctions';
import ProjectTrackerPlugin from '../main';

/**
 * Manager class for projects
 */

export class MyProjectManager {
	constructor(
		private app: App,
		private plugin: ProjectTrackerPlugin,
		private getPeoplePath: () => string
	) {
		this.app = app
	}

	getProjects(): ProjectInfo[] {
		// Get all projects and return their status
		const files = this.app.vault.getMarkdownFiles();
		const projectFiles = files.filter(file =>
			file.path.startsWith("Projects/")  // Get all md files in the Projects folder
		);
		
		return projectFiles.map(file => {
			const targetHours = getFrontmatterNumber(this.app.metadataCache, file, "targetHours")
			const targetPeriod = getFrontmatterString(this.app.metadataCache, file, "targetPeriod")


			return {
				file: file,
				name: file.basename,
				status: getFrontmatterString(this.app.metadataCache, file, "Project Status"),
				client: getFrontmatterString(this.app.metadataCache, file, "Primary"),
				targetHours: this.getTimeTarget(targetHours, targetPeriod as TimePeriod)
			}
			

		})
		.sort((a, b) =>
			a.name.localeCompare(b.name)
		);
	}

	getActiveProjects(): ProjectInfo[] {
		return this.getProjects().filter(project =>
			project.status === "Active"
		);	
	}

	getArchivedProjects(): ProjectInfo[] {
		return this.getProjects().filter(project =>
			project.status === "Archived" ||
			project.status === "Inactive"
		);
	}

	getProjectInfoByLink(linkText: string | undefined): ProjectInfo | undefined {
		if (linkText === undefined) {
			return undefined;
		}

		return this.getActiveProjects().find(
			p => p.file.path === linkText
		) ?? undefined;
	}

	getFileProject(file: TFile): ProjectInfo[] {
		const projectPathRaw = getFrontmatterStringArray(this.app.metadataCache, file, "project")

		if (
			projectPathRaw === undefined
		) {
			return [];
		}
		const projectPaths = Array.isArray(projectPathRaw)
			? projectPathRaw
			: [projectPathRaw];

		const activeProjects = this.getActiveProjects();

		return projectPaths.flatMap(projectPathRaw => {
			const projectPath = normalizeWikiLink(projectPathRaw);
			const projectFile = this.app.metadataCache.getFirstLinkpathDest(
				projectPath,
				file.path
			)
			if (projectFile === null) {
				return [];
			}

			const project = activeProjects.find(
				p => p.file.path === projectFile.path
			);
			return project === undefined ? [] : [project]

		})
		/*const projectPath = normalizeWikiLink(projectPathRaw);
		const projectFile = this.app.metadataCache.getFirstLinkpathDest(
			projectPath,
			file.path
		)
		

		return this.getActiveProjects().find(
			p => p.file.path === projectFile.path
		)*/
	}

	getProjectInfoByPath(path: string | undefined): ProjectInfo | undefined {
		if (path === undefined) {
			return undefined;
		}
		// handle if input string doesn't have extension
		const file = this.app.metadataCache.getFirstLinkpathDest(path, "");
		if (file === null) {
			return undefined;
		}

		return this.getActiveProjects().find(
			p => p.file.path === file.path
		)
	}

	getProjectNameByPath (path: string[]): string[];
	getProjectNameByPath (path: string): string;
	getProjectNameByPath (path: string | string[]): string | string[];
	getProjectNameByPath (
		path: string | string[]
	): string | string[] {

		const projects = this.getActiveProjects();

		if (Array.isArray(path)) {
			return path.map(p => projects.find(project => project.file.path === p)?.name ?? "Unknown")
		} else {
			return projects.find(p => p.file.path === path)?.name ?? "Unknown";

		}
	}

	async goToProjectView(path: string) {
		await this.plugin.openProjectinTracker(path)
	}

	getTimeTarget(
		hoursValue: number,
		periodValue: TimePeriod
	): TimeTarget | undefined {
		// parse and validate the target values
		if (
			!Number.isFinite(hoursValue) ||
			hoursValue <= 0
		) {
			return undefined
		}

		if (
			periodValue !== "day" &&
			periodValue !== "week" &&
			periodValue !== "month"
		) {
			return undefined
		}
		return {
			hours: hoursValue,
			period: periodValue
		}

	}
	getClientList(): string[] {
		// Get all clients listed across all projects
		const files = this.app.vault.getMarkdownFiles();
		const clients = files
			.filter(file => file.path.startsWith("Projects/"))  // Get all md files in the Projects folder
			.map(file => getFrontmatterString(this.app.metadataCache, file, "Primary"))
			.filter(client => client.length > 0)
			.map(client => normalizeWikiLink(client))

		return [...new Set(clients)].sort((a, b) =>
				a.localeCompare(b)
			);

	}

	getCollaboratorList(): string[] {
		// Get all collaborators listed across projects
		const files = this.app.vault.getMarkdownFiles();
		const collaborators = files
			.filter(file => file.path.startsWith("Projects/"))  // Get all md files in the Projects folder
			.flatMap(file => getFrontmatterStringArray(this.app.metadataCache, file, "Collaborators"))
			.filter(collaborator => collaborator.length > 0)
			.map(collaborator => normalizeWikiLink(collaborator));


		return [...new Set(collaborators)].sort((a, b) =>
			a.localeCompare(b)
		);

	}

	async addNewProject(): Promise<void> {
		// get the clients and collaborators, if any (which, come on, there should be unless this whole thing is being used for the first time)
		const clientList = this.getClientList();
		const collabList = this.getCollaboratorList();

		const context: ProjectContext = {
			clients: clientList,
			collaborators: collabList
		}

		const options: ProjectModalOptions = {
			context: context,
			onSubmit: async (request) => {
				const newFile = await this.createProjectFile(request);
				await this.app.workspace.getLeaf(false).openFile(newFile);
			}
		}

		new ProjectModal(
			this.app,
			options
		).open();
	}

	async createProjectFile(
		project: CreateProjectRequest
	): Promise<TFile> {
	
		let newFile: TFile;

		const projectID = crypto.randomUUID();
		const filename = `${project.name}`
		const path = `Projects/${filename}.md`;
		const collaborators = this.formatCollaborators(project.collaborators);
		const creationTS = formatDate(undefined, "datetime_long");
		const clientText = this.formatClient(project.client)
		const content =
			`---
Project Status: Active
${clientText}
${collaborators}
projectID: ${projectID}
Creation Date: "${creationTS}"
type: project
tags:
  - 
targetHoursWeek: 
---


## Notes


`;

		newFile = await createFileSafely(this.app.vault, path, content);

		return newFile;

	}

	private formatClient(client: string | null): string {
		if (!client) {
			return "Primary: "
		}
		const peoplePath = this.getPeoplePath();
		
		const file = this.app.vault
			.getMarkdownFiles()
			.find(file =>
				file.parent?.path === `${peoplePath}` &&
				file.basename === client
			)
		const value = file
			? `[[${file.path}|${client}]]`
			: client

		const clientPath = `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;


		return `Primary: ${clientPath}`;

	}

	private formatCollaborators(collaborators: string[]): string {
		if (collaborators.length === 0) {
			return "Collaborators:\n  -"
		}
		const peoplePath = this.getPeoplePath(); 
		const lines = collaborators.map(collab => {
			const file = this.app.vault
				.getMarkdownFiles()
				.find(file =>
					file.parent?.path === `${peoplePath}` &&
					file.basename === collab
				)
			const value = file
				? `[[${file.path}|${collab}]]`
				: collab

			return `  - "${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
		});

		return `Collaborators:\n${lines.join("\n")}`;
		
	}

	async updateTargetTime(project: ProjectInfo, hours: number): Promise<void> {
		
		if (hours <= 0) {
			await deleteFrontmatterValue(this.app, project.file, "targetHoursWeek")
		} else {
			await setFrontmatterValue(this.app, project.file, "targetHoursWeek", hours)
		}
		
	}
	
	
}

