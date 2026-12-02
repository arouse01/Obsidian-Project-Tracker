import {
	App,
	PluginSettingTab,
	// Setting,
	SettingDefinitionItem
} from 'obsidian';
import { ROUNDING_TYPES } from '@/utils/constants';
import ProjectTrackerPlugin from '@/main';

export interface IssueTrackerSettings {
	nextIssueID: number;
	pluginDataFolder: string;
	timeRoundingType: keyof typeof ROUNDING_TYPES,
	timeRoundingMinutes: number;
	// timeLogPath: string;
	// timeAllocPath: string;
	// todoLogPath: string;
	peoplePath: string;
	devNotePath: string;
	// notificationLogPath: string;
	allowNotifications: boolean;
}

export const DEFAULT_SETTINGS: IssueTrackerSettings = {
	nextIssueID: 1,
	pluginDataFolder: 'Project Management',
	timeRoundingType: 'out',
	timeRoundingMinutes: 15,
	peoplePath: 'Organizations/',
	devNotePath: 'Notes/Obsidian Notes',
	
	allowNotifications: true
};



export class IssueTrackerSettingTab extends PluginSettingTab {
	plugin: ProjectTrackerPlugin;

	constructor(app: App, plugin: ProjectTrackerPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}
	getSettingDefinitions (): SettingDefinitionItem[] {
		return [
			{
				type: 'group',
				heading: 'Paths',
				items: [
					{
						name: 'Plugin data folder',
						desc: 'The folder that stores .json files (e.g. time log, notification log, todos)',
						control: {
							type: 'folder',
							key: 'pluginDataFolder',
							placeholder: 'Select a .json...',
						}
					},
					{
						name: 'People folder',
						desc: 'Path to the folder where client Markdown files are stored',
						control: {
							type: 'folder',
							key: 'peoplePath',
							placeholder: 'Select a folder...',
						}
					}
				]
			},
			{
				type: 'group',
				heading: 'Issues',
				items: [
					{
						name: 'Next issue ID',
						desc: 'ID number of the next created issue',
						control: {
							type: 'number',
							key: 'nextIssueID', // Maps directly to this.plugin.settings.myToggleSetting
						}
					}
				]
			},
			{
				type: 'group',
				heading: 'Time management',
				items: [
					{
						name: 'Rounding',
						desc: 'How to round start and stop times',
						control: {
							type: 'dropdown',
							key: 'timeRoundingType',
							defaultValue: 'out',
							options: ROUNDING_TYPES
						}
					},
					{
						name: 'Round to',
						desc: 'Round start and stop times to: ',
						visible: () => this.plugin.settings.timeRoundingType !== "none",
						control: {
							type: 'number',
							key: 'timeRoundingMinutes',
						}
					},
					// {
					// 	name: 'Recalculate time summaries',
					// 	desc: 'Round start and stop times to: ',
					// 	visible: () => this.plugin.settings.timeRoundingType !== "none",
					// 	control: {
					// 		type: 'number',
					// 		key: 'timeRoundingMinutes',
					// 	}
					// },
					{
						name: 'Allow time limit notifications',
						desc: `Allow popups when a project's entered time exceeds the target time`,
						control: {
							type: 'toggle',
							key: 'allowNotifications',
						}
					}
				]
			},
			{
				type: 'group',
				heading: 'Advanced settings',
				items: [
					{
						name: 'Plugin developer note',
						desc: "The markdown file that contains developer's working notes",
						control: {
							type: 'file',
							key: 'devNotePath',
							placeholder: 'Select a Markdown file...'
						}
					}
				]
			}
		];
	}

// 	.onChange (async (value) => {
// 	this.plugin.settings.timeRoundingType = value;
// 	await this.plugin.saveSettings();

// 	this.plugin.events.trigger("settings-updated");
// });
	// buildPeoplePathField(parent: HTMLElement): void {
	// 	new Setting(parent)
	// 		.setName('Primary/collaborator path')
	// 		.setDesc('Path to the folder that contains notes for primaries and collaborators')
	// 		.addText(text =>
	// 			text.setValue(this.plugin.settings.peoplePath)
	// 				.onChange(async (value) => {
	// 					this.plugin.settings.peoplePath = value;
	// 					await this.plugin.saveSettings();
	// 				})
	// 				.inputEl.addClass('wide-setting-input')
	// 		);
	// }

	// buildDevNotePathField(parent: HTMLElement): void {
	// 	new Setting(parent)
	// 		.setName('Plugin dev notes path')
	// 		.setDesc('Path to the note with plugin notes')
	// 		.addText(text =>
	// 			text.setValue(this.plugin.settings.devNotePath)
	// 				.onChange(async (value) => {
	// 					this.plugin.settings.devNotePath = value;
	// 					await this.plugin.saveSettings();
	// 				})
	// 				.inputEl.addClass('wide-setting-input')
	// 		);
	// }


}
