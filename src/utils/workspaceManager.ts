import {
	Plugin,
	Workspace,
	// TFile,
    DataAdapter,
    WorkspaceLeaf
} from 'obsidian';
import { CreateModalRequest, ModalContext } from './types';
import { GenericModal } from './genericModal';


// Keeping these interfaces here because this whole part depends on Obsidian's built-in Workspaces plugin, and I don't want to break the whole project manager plugin if there's a disagreement with Workspaces

interface WorkspacesData {
	workspaces: Record<string, SavedWorkspace>;
	active: string;
}

interface SavedWorkspace {
	main: WorkspaceNode;
	left?: WorkspaceNode;
	right?: WorkspaceNode;
	"left-ribbon"?: {
		hiddenItems: Record<string, boolean>;
	}
	active?: string;
	mtime: string;
}

interface WorkspaceNode {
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

export class WorkspaceManager {
	private plugin: Plugin;
	private workspace: Workspace;
	private workspaceSelector!: HTMLSelectElement;
	currentWorkspace: string | undefined;
	// private workspacePath: string;
	private workspacesPath: string;

	private adapter: DataAdapter;
	private isSwitchingWorkspace: boolean = false;

	constructor(plugin: Plugin) {
		this.plugin = plugin;
		this.workspace = plugin.app.workspace
		this.workspacesPath = `${this.plugin.app.vault.configDir}/workspaces.json`;
		// this.workspacePath = `${this.plugin.app.vault.configDir}/workspace.json`;
		this.adapter = this.plugin.app.vault.adapter;
	}

	initialize(): void {
		void this.createSelector()
		

		this.plugin.registerEvent(
			this.workspace.on("layout-change", () => {

					void this.saveWorkspace()


			})
		);
	}

	async createSelector() {
		// separate function so we can put it where we want without having to 
		const label = this.plugin.addStatusBarItem()
		label.createEl("label", {
			text: "Workspace"
		});
		const selector = this.plugin.addStatusBarItem()
		this.workspaceSelector = selector.createEl("select", {
			cls: 'dropdown-new'
		});
		void this.updateSelectorValues()

		const data = await this._loadWorkspacesFile()
		this.workspaceSelector.value = data.active
		this.currentWorkspace = data.active

		this.workspaceSelector.addEventListener("change", () => {
			const name = this.workspaceSelector.value;
			void this._switchWorkspace(name);
		})

		
	}

	private _getTabs(node: WorkspaceNode | undefined): WorkspaceNode | null {
		if (node === undefined) {
			return null
		}
		if (node.type === "tabs") {
			return node;
		}

		if (node.children) {
			for (const child of node.children) {
				const result = this._getTabs(child);

				if (result) return result;
			}
		}

		return null;
	}

	async updateSelectorValues(): Promise<void> {
		this.workspaceSelector.empty()

		const exists = await this.adapter.exists(this.workspacesPath)
		if (exists) {
			const content = await this.adapter.read(this.workspacesPath);
			const data = JSON.parse(content) as WorkspacesData;

			const workspaceNames = Object.keys(data.workspaces)
			const empty = this.workspaceSelector.createEl("option");
			empty.value = "None";
			empty.text = "";

			for (const name of workspaceNames) {
				const option = this.workspaceSelector.createEl("option");
				option.value = name;
				option.text = name;
			}
			const option = this.workspaceSelector.createEl("option");
			option.value = "new";
			option.text = "(Save as new)";
		}
		if (this.currentWorkspace) {
			this.workspaceSelector.value = this.currentWorkspace
		} else {
			this.workspaceSelector.value = ""
		}
	}

	async _loadWorkspacesFile(): Promise<WorkspacesData > {

		const exists = await this.adapter.exists(this.workspacesPath)
		if (exists) {
			const content = await this.adapter.read(this.workspacesPath);
			const data = JSON.parse(content) as WorkspacesData;
			return data;
		} else {
			return {
				workspaces: {},
				active: ""
			}
		}
	}

	async saveWorkspace(): Promise<void> {
		if (!this.isSwitchingWorkspace && this.currentWorkspace) {
			await this._saveWorkspacesFile(this.currentWorkspace)
		}
	}

	async _saveWorkspacesFile(name: string): Promise<void> {
		const data = await this._loadWorkspacesFile()
		const savedWorkspace = data.workspaces[name];
		if (!savedWorkspace) {
			console.error(`Workspace "${name}" not found.`);
			return;
		}

		// get current layout
		const currentLayout = this.workspace.getLayout()

		// Find tabs containers
		const savedTabs = this._getTabs(savedWorkspace.main);
		const currentTabs = this._getTabs(currentLayout.main as WorkspaceNode);

		if (!savedTabs || !currentTabs) {
			console.error("Could not locate workspace tabs.");
			return;
		}
		// Update only the tab information
		savedTabs.children = currentTabs.children;
		savedTabs.currentTab = currentTabs.currentTab;

		// Update active leaf and modification time
		savedWorkspace.active = currentLayout.active as string;
		savedWorkspace.mtime = new Date().toISOString();

		data.active = name
		// Write updated data
		await this.adapter.write(
			this.workspacesPath,
			JSON.stringify(data, null, 2)
		);

	}

	private async  _newWorkspaceModal(): Promise<void> {
		const context: ModalContext = {
			items: [
				{
					type: "string",
					text: "Workspace name"
				}
			]
		}
		new GenericModal(this.plugin.app, {
			context: context,
			onSubmit: async (responses: CreateModalRequest) => {
				const newName = responses.responses[0]
				if (newName) {
					await this.addNewWorkspace(newName)
				}

			}
		}).open();
	}

	async addNewWorkspace(name: string): Promise<void> {
		
		const data = await this._loadWorkspacesFile()

		if (data.workspaces[name]) {
			throw new Error(`Workspace "${name}" already exists.`);
		}

		// get current layout
		const currentLayout = this.workspace.getLayout()

		data.workspaces[name] = {
			...currentLayout,
			mtime: new Date().toISOString()
		} as SavedWorkspace;

		data.active = name;

		await this.adapter.write(
			this.workspacesPath,
			JSON.stringify(data, null, 2)
		);
		await this.updateSelectorValues()
		await this._switchWorkspace(name)
	}

	private async _switchWorkspace(name: string): Promise<void> {
		// in theory this should hide the animations of the tabs being created and destroyed during a workspace switch, but it doesn't work too well

		const workspaceEl = this.workspace.containerEl;
		workspaceEl.addClass("workspace-switching");

		try {
			await this._loadWorkspace(name);
		} finally {
			workspaceEl.removeClass("workspace-switching");
		}
	}

	async _loadWorkspace(name: string): Promise<void> {
		if (name === "new") {
			await this._newWorkspaceModal()
			return	
		}
		if (name === "None") {
			if (this.currentWorkspace) {
				// reset selector to the current workspace
				this.workspaceSelector.value = this.currentWorkspace
			}
			return
		}
		// this.currentWorkspace = name;

		const data = await this._loadWorkspacesFile()
		const workspace = data.workspaces[name]
		if (!workspace) {
			console.error(`Workspace "${name}" not found.`);
			return;
		}

		const tabs = this._getTabs(workspace?.main)

		if (!tabs) {
			console.error(`No tabs found in workspace "${name}".`);
			return;
		}
		
		this.isSwitchingWorkspace = true;

		try {
			// save current workspace
			if (this.currentWorkspace) {
				await this._saveWorkspacesFile(this.currentWorkspace)
			}


			// clear existing leaves
			const existingLeaves: WorkspaceLeaf[] = [];

			this.workspace.iterateRootLeaves(leaf => {
				existingLeaves.push(leaf);
			});

			// restore saved tabs
			const restoredLeaves: WorkspaceLeaf[] = [];

			for (let i = 0; i < (tabs.children ?? []).length; i++) {
				const tab = tabs.children![i]!;

				if (tab.type !== "leaf" || !tab.state) continue;

				// Reuse an existing leaf for the first tab
				// and create new tabs for subsequent entries
				const leaf = i === 0 && existingLeaves.length > 0
					? existingLeaves[0]
					: this.workspace.getLeaf("tab");
				if (leaf) {
					await leaf.setViewState(tab.state);
					leaf.setPinned(tab.pinned ?? false);

					restoredLeaves.push(leaf);
				}
			}

			// remove any remaining old leaves
			for (const leaf of existingLeaves.slice(1)) {
				leaf.detach();
			}

			// finally restore selected tab
			const currentTab = tabs.currentTab ?? 0;
			const activeLeaf = restoredLeaves[currentTab];

			if (activeLeaf) {
				this.workspace.setActiveLeaf(activeLeaf, { focus: true });
			}
			

			// Update active workspace
			this.currentWorkspace = name;

		} finally {
			this.isSwitchingWorkspace = false;
		}
		// const mainTabs = data.workspaces[name].main
	}
		

	

}
