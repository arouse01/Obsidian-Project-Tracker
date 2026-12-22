import {
	App,
	Modal,
	Notice,
	Setting
} from 'obsidian';
import {
	SessionAction,
	// SessionContext,
	TimeModalInputContext,
	TimeModalOutput
} from '@/utils/types';

export type TimeModalField =
	| "startDisplay"
	| "startTS"
	| "stopTS"
	| "duration"
	| "note"

const TIME_MODAL_FIELDS: Record<SessionAction, TimeModalField[]> = {
	start: ["startDisplay", "startTS", "note"],
	stop: ["startDisplay", "stopTS", "duration", "note"],
	stopAll: ["startDisplay", "stopTS", "note"],
	add: ["startDisplay", "startTS", "stopTS", "duration", "note"],
	edit: ["startDisplay", "startTS", "stopTS", "duration", "note"]
}


interface durationFields {
	hour: HTMLInputElement;
	minute: HTMLInputElement;
}

export class TimeModal extends Modal {

	/** 
	 *	 ┌────────────────────────────────────┐
	 *	 │       Session started at:          │
	 *	 │       YYYY-MM-ddThh:mm (prj)       │
	 *	 │                                    │
	 *	 │ Start at     Stop at      Duration │
	 *	 │ [___________][___________][______] │
	 *	 │                                    │
	 *	 │ Desc                               │
	 *	 │ [________________________________] │
	 *	 │                                    │
	 *	 │                   [ OK ][ Cancel ] │
	 *	 └────────────────────────────────────┘
	 *
	 *
	 * 
	 */

	private options: TimeModalInputContext;
	private onSubmit;

	private timestampStartInput!: HTMLInputElement;
	private timestampStopInput!: HTMLInputElement;
	private durationInputHour!: HTMLInputElement;
	private durationInputMinute!: HTMLInputElement;
	private noteInput!: HTMLTextAreaElement;


	// store startTime as separate from field because in some modes start time doesn't get its own field but we still need the value to calculate duration
	private startTime: Date | undefined;  

	constructor(
		app: App,
		options: TimeModalInputContext,
		onSubmit: (data:TimeModalOutput) => Promise<void>

	) {
		super(app);
		this.options = options;
		this.onSubmit = onSubmit;
	}

	onOpen() {
		const { contentEl } = this;

		// this.setTitle('Create Issue');
		contentEl.empty();

		const form = contentEl.createDiv({ cls: "issue-form font-size-12" });

		const fields = TIME_MODAL_FIELDS[this.options.mode]

		if (fields.includes("startDisplay")) {
			this.buildStartTimeDisplay(form)
		}

		const timeDiv = form.createDiv({ cls: "issue-form control-row center-align" })

		if (fields.includes("startTS")) {
			this.timestampStartInput = this.createTimestampField(timeDiv, "start", this.options.mode !== "add")
		}

		if (fields.includes("stopTS")) {
			this.timestampStopInput = this.createTimestampField(timeDiv, "stop", this.options.mode !== "add")
		}

		if (fields.includes("duration")) {
			const { hour, minute } = this.createDurationField(timeDiv)!
			this.durationInputHour = hour;
			this.durationInputMinute = minute;
			this.updateDurationFromStopTimestamp()
		}

		// this.buildTimestampField(form);
		if (fields.includes("note")) {
			this.noteInput = this.buildNoteField(form);
		}

		this.buildButtons(form);


	}

	onClose() {
		// const { contentEl } = this;
		this.contentEl.empty();
	}

	buildStartTimeDisplay (parent: HTMLElement): void {
		const infoText = parent.createDiv();
		infoText.addClass("time-modal-secondary");
		switch (this.options.mode) {
			case "start": {
				infoText.setText(`New session for ${this.options.projectName}`)
				break
			}
			case "stop": {
				// display session start time
				infoText.setText(`Session started at:`)
				infoText.createEl("br");
				this.startTime = new Date(this.options.session.start);
				const localStartTime = this.getDateTimeLocalValue(this.startTime)

				infoText.appendText(`${localStartTime} (${this.options.projectName})`)
				break
			}
			case "stopAll": {
				// display session start times in table
				infoText.setText(`Sessions started at:`)

				const tableEl = infoText.createEl('table', { cls: 'summary-section' });
				const tableHeaderEl = tableEl.createEl('thead');
				const headerRowEl = tableHeaderEl.createEl('tr');
				headerRowEl.createEl('th', { text: 'Project' });
				headerRowEl.createEl('th', { text: 'Time' });

				const options = this.options
				const tableBodyEl = tableEl.createEl('tbody');
				this.options.sessions.forEach((session, index) => {
					const row = tableBodyEl.createEl('tr');

					const projectCell = row.createEl('td');
					const timeCell = row.createEl('td');

					const projectName = options.projectNames[index]!

					projectCell.setText(projectName);
					timeCell.setText(this.getDateTimeLocalValue(new Date(session.start)))

				})
				break
			}
			case "add": {
				infoText.setText(`Adding completed session for ${this.options.projectName}`)
				break
			}
			case "edit": {
				infoText.setText(`Editing session for ${this.options.projectName}`)
				break
			}
		}


	}

	buildTimestampField(parent: HTMLElement): void {
		switch (this.options.mode) {
			case "start":
				this.timestampStartInput = this.createTimestampField(parent, "start", true)
				break;
			case "stop": {
				this.timestampStopInput = this.createTimestampField(parent, "stop", true)
				const { hour, minute } = this.createDurationField(parent)!
				this.durationInputHour = hour;
				this.durationInputMinute = minute;
				this.updateDurationFromStopTimestamp()

				break;
			}
			case "stopAll":
				this.timestampStopInput = this.createTimestampField(parent, "stop", true)
				break;
			case "add": {
				this.timestampStartInput = this.createTimestampField(parent, "start");
				this.timestampStopInput = this.createTimestampField(parent, "stop");
				const { hour, minute } = this.createDurationField(parent)!
				this.durationInputHour = hour;
				this.durationInputMinute = minute;
				this.updateDurationFromStopTimestamp()
				break;
			}
			case "edit": {
				this.timestampStartInput = this.createTimestampField(parent, "start",);
				this.timestampStopInput = this.createTimestampField(parent, "stop");
				const { hour, minute } = this.createDurationField(parent)!
				this.durationInputHour = hour;
				this.durationInputMinute = minute;
				this.updateDurationFromStopTimestamp()
				break;
			}
		}
	}

	createTimestampField(parent: HTMLElement, fieldMode: "start" | "stop", fillCurrent: boolean = false): HTMLInputElement {
		// mode is whether to create the Start field or the End field
		// this.options.mode is whether the modal window being created is for 

		const fieldDiv = parent.createDiv({cls: "progress-section"});
		let labelText: string
		switch (fieldMode) {
			case "start":
				labelText = "Start at"
				break;
			case "stop":
				labelText = "Stop at"
				break;
		}

		fieldDiv.createEl("label", { text: labelText });
		const field = fieldDiv.createEl("input", { type: "datetime-local" });
		// field.setCssStyles({ width: "180px" })
		if (fillCurrent) {
			field.value = this.getDateTimeLocalValue(new Date());
		}
		if (this.options.mode === "edit") {
			// for edit mode, set values and attach event listeners
			if (fieldMode === "start") {
				field.value = this.getDateTimeLocalValue(this.options.session.start)
			} else {
				field.value = this.getDateTimeLocalValue(this.options.session.end)
			}
		}
		if (fieldMode === "start" && this.options.mode !== "start") {
			// we don't need to trigger anything if we're in start mode because there's no duration to calculate
			this.startTime = new Date(field.value)
			field.addEventListener("change", () => {
				this.startTime = new Date(field.value)
				this.updateDurationFromStopTimestamp()
			})
		} else if (fieldMode === "stop") {
			// in Stop mode, update this.startTime every time the start timestamp field is updated
			field.addEventListener("change", () => {
				this.updateDurationFromStopTimestamp()
			})
		}

		 return field
	}

	createDurationField(parent: HTMLElement): durationFields | null {
		/*		
		// duration field only created for "stop" and "add" modes
		if (this.options.mode !== "stop" &&
			this.options.mode !== "add") {
			return null
		}
		*/

		const fieldDiv = parent.createDiv({ cls: "progress-section" });
		fieldDiv.createEl("label", { text: "Duration", cls: "center-align" });

		const durationDiv = fieldDiv.createDiv({ cls: "hour-minute-box center-align" });
		const hoursField = durationDiv.createEl("input", { type: "text", cls: "hour-minute-field", value: "hh" });
		hoursField.inputMode = "numeric";
		// hoursField.maxLength = 3
		hoursField.setCssStyles({textAlign: "right"})
		durationDiv.createEl("label", { text: ":" });
		const minutesField = durationDiv.createEl("input", { type: "text", cls: "hour-minute-field", value: "mm" });
		minutesField.inputMode = "numeric";
		minutesField.maxLength = 2

		// update end timestamp
		hoursField.addEventListener("change", () => {
			this.updateStopTimestampFromDuration()			
		});
		minutesField.addEventListener("change", () => {
			this.updateStopTimestampFromDuration()
		});

		// navigation and handling of values
		hoursField.addEventListener("click", () => {
			if (hoursField.value === "hh") {
				hoursField.select()
			}
		})
		hoursField.addEventListener("keydown", (event: KeyboardEvent) => {
			if (event.key === "ArrowRight" &&
				hoursField.selectionStart === hoursField.value.length) {
				event.preventDefault();
				minutesField.focus();
				minutesField.setSelectionRange(0, 0);
				return
			}
			
		});
		hoursField.addEventListener("input", () => {
			const value = hoursField.value

			if (value.length >= 2) {
				// hours have been entered, move to minutes field
				this.updateStopTimestampFromDuration()
				minutesField.focus();
				minutesField.setSelectionRange(0, 3);
			}

		});

		minutesField.addEventListener("click", () => {
			if (minutesField.value === "minutes") {
				minutesField.select()
			}
		})
		minutesField.addEventListener("keydown", (event: KeyboardEvent) => {
			if (event.key === "ArrowLeft" &&
				minutesField.selectionStart === minutesField.value.length) {
				event.preventDefault();
				hoursField.focus();
				hoursField.setSelectionRange(3, 3);
			}
		});
		minutesField.addEventListener("input", () => {
			const value = Number(minutesField.value)
			if (value > 59) {
				minutesField.value = "59";
				minutesField.select();
			}
		})
		return { hour: hoursField, minute: minutesField }
	}

	buildNoteField(parent: HTMLElement): HTMLTextAreaElement {
		const fieldDiv = parent.createDiv();
		let labelText: string
		labelText = "Description (optional)"


		fieldDiv.createEl("label", { text: labelText });
		const field = fieldDiv.createEl("textarea", {attr: {rows: "3"} });
		// field.setCssStyles({ height: "64px" })

		if (
			this.options.mode === "edit" || 
			this.options.mode === "stop"
		) {
			field.value = this.options.session.note ?? ""
		}
		return field;
	}
	/*private durationStringtoMs(value: string): number | null {
		const [hoursString, minutesString] = value.split(":")
		const rawHours = Number(hoursString)
		const rawMinutes = Number(minutesString)
		// if user entered a number without a colon, coerce to just number of minutes
		// rawMinutes would be NaN because the value would be entirely in rawHours
		let hours: number;
		let minutes: number;
		if (isNaN(rawMinutes)) {
			hours = 0;
			minutes = rawHours
		} else {
			hours = rawHours
			minutes = rawMinutes
		}

		// also coerce to nearest whole minute
		minutes = Math.round(minutes)
		
		if (
			!Number.isInteger(hours) ||
			!Number.isInteger(minutes) ||
			hours < 0 ||
			minutes < 0 ||
			minutes >= 60
		) {
			return null;
		}
		return (hours * 60 + minutes) * 60 * 1000;
	}*/

	private updateStopTimestampFromDuration(): void {
		if (this.startTime) {
			// const durationMs = this.durationStringtoMs(this.durationInput.value)
			// const durationMinParse = isNaN(this.durationInputMinute.valueAsNumber) : 0 ? this.durationInputMinute.valueAsNumber
			const hourNumber = Number(this.durationInputHour.value)
			const minuteNumber = Number(this.durationInputMinute.value)
			const durationMin = (isNaN(hourNumber) ? 0 : hourNumber) * 60 + (isNaN(minuteNumber) ? 0 : minuteNumber)
			const durationMs = durationMin * 60 * 1000
			if (durationMs === null) {
				return;
			}
			const stopTimestamp = this.startTime.getTime() + durationMs

			this.timestampStopInput.value = this.getDateTimeLocalValue(new Date(stopTimestamp))
		}
	}

	private updateDurationFromStopTimestamp(): void {

		const endTime = new Date(this.timestampStopInput.value)
		if (
			this.startTime &&
			!isNaN(endTime.getTime())
		) {
			const durationMinutes = Math.round((endTime.getTime() - this.startTime.getTime()) / (60 * 1000)) // round to nearest minute so duration doesn't return fractions
			if (durationMinutes > 0) {
				this.durationInputHour.value = String(Math.floor(durationMinutes / 60)).padStart(2, '0')
				this.durationInputMinute.value = String(durationMinutes % 60).padStart(2, '0')
			}
			// this.durationInput.value = formatMinutesToDuration(durationMinutes)
		}
	}

	
	// buildTimeButtons(parent: HTMLElement, mode: "start" | "stop"): void {
		


	// }

	buildButtons(parent: HTMLElement) {
		new Setting(parent)
			.addButton(button => {
				button
					.setButtonText("OK")
					.setCta()
					.onClick(async () => {
						const noteText = this.noteInput.value
						switch (this.options.mode) {
							case "start": {
								const timestamp = new Date(this.timestampStartInput.value)
								// Validate there's a value in the field
								if (Number.isNaN(timestamp.getTime())) {
									new Notice("Please enter a valid date and time.");
									return;
								}

								await this.onSubmit({
									mode: this.options.mode,
									timestampStart: timestamp,
									noteText: noteText,
									projectPath: this.options.projectPath
								});
								break;
							}
							case "stop": {
								const timestamp = new Date(this.timestampStopInput.value)
								// Validate there's a value in the field
								if (Number.isNaN(timestamp.getTime())) {
									new Notice("Please enter a valid date and time.");
									return;
								}

								let tooLong: boolean = false;
								// if we're stopping a session(s), sessionStart has to have a value. Can't stop a session with no start time!
								
								const sessionStart = new Date(this.options.session.start);
								if (timestamp <= sessionStart) {
									new Notice(
										"Stop time must be after the session start time."
									);
									return;
								}
								// 12 hours * 60 min/hr * 60 sec/min * 1000 ms/sec
								if (timestamp.getTime() - sessionStart.getTime() > (12 * 60 * 60 * 1000)) {
									tooLong = true;
								}
								
								if (tooLong) {
									const approved = await this.confirmLongSession()
									if (!approved) {
										return;
									}
								}
								await this.onSubmit({
									mode: this.options.mode,
									projectPath: this.options.session.projectPath,
									timestampStop: timestamp,
									noteText: noteText
								});
								break;
							}
							case "stopAll": {
								const timestamp = new Date(this.timestampStopInput.value)
								// Validate there's a value in the field
								if (Number.isNaN(timestamp.getTime())) {
									new Notice("Please enter a valid date and time.");
									return;
								}

								let tooLong = 0;
								// if we're stopping a session(s), sessionStart has to have a value. Can't stop a session with no start time!
								for (const session of this.options.sessions) {
									const sessionStart = new Date(session.start);
									if (timestamp <= sessionStart) {
										new Notice(
											"Stop time must be after the session start time."
										);
										return;
									}
									// 12 hours * 60 min/hr * 60 sec/min * 1000 ms/sec
									if (timestamp.getTime() - sessionStart.getTime() > (12 * 60 * 60 * 1000)) {
										tooLong++
									}
								}
								if (tooLong > 0) {
									const approved = await this.confirmLongSession()
									if (!approved) {
										return;
									}
								}
								await this.onSubmit({
									mode: this.options.mode,
									timestampStop: timestamp,
									noteText: noteText
								});

								break;
							}

							case "add": {
								const startTime = new Date(this.timestampStartInput.value)
								const stopTime = new Date(this.timestampStopInput.value)

								// Validate there's a value in the field
								if (Number.isNaN(startTime.getTime())) {
									new Notice("Please enter a valid start date and time.");
									return;
								}
								if (Number.isNaN(stopTime.getTime())) {
									new Notice("Please enter a valid end date and time.");
									return;
								}

								await this.onSubmit({
									mode: this.options.mode,
									projectPath: this.options.projectPath,
									timestampStart: startTime,
									timestampStop: stopTime,
									noteText: noteText
								});
								break;
							}

							case "edit": {
								const startTime = new Date(this.timestampStartInput.value)
								const stopTime = this.timestampStopInput.value ? new Date(this.timestampStopInput.value) : null

								// Validate there's a value in the field
								if (Number.isNaN(startTime.getTime())) {
									new Notice("Please enter a valid start date and time.");
									return;
								}
								// if (Number.isNaN(stopTime.getTime())) {
								// 	new Notice("Please enter a valid end date and time.");
								// 	return;
								// }

								await this.onSubmit({
									mode: this.options.mode,
									id: this.options.session.id,
									timestampStart: startTime,
									timestampStop: stopTime,
									noteText: noteText
								});
								break;
							}
						}
						

						this.close();

					});

			})
			.addButton(button => {

				button
					.setButtonText("Cancel")
					.onClick(() => this.close());

			});
	}

	private getDateTimeLocalValue(date: Date | null): string {
		if (date) {
			const year = date.getFullYear();
			const month = String(date.getMonth() + 1).padStart(2, "0");
			const day = String(date.getDate()).padStart(2, "0");
			const hours = String(date.getHours()).padStart(2, "0");
			const minutes = String(date.getMinutes()).padStart(2, "0");

			return `${year}-${month}-${day}T${hours}:${minutes}`;
		}
		else {
			return ""
		}
	}

	private async confirmLongSession(): Promise<boolean> {
		return new Promise((resolve) => {
			const modal = new Modal(this.app);

			modal.titleEl.setText("Long session");

			modal.contentEl.createEl("p", {
				text: "One or more sessions is over 12 hours long. Are you sure you want to continue?"
			});

			const buttonContainer = modal.contentEl.createDiv({
				cls: "modal-button-container"
			});

			buttonContainer.createEl("button", {
				text: "Cancel"
			}).addEventListener("click", () => {
				resolve(false);
				modal.close();
			});

			buttonContainer.createEl("button", {
				text: "OK",
				cls: "mod-cta"
			}).addEventListener("click", () => {
				resolve(true);
				modal.close();
			});

			modal.onClose = () => {
				// Treat closing the modal with X/Escape as Cancel
				resolve(false);
			};

			modal.open();
		});
	}

}
