import {
	App,
	Modal,
	Notice,
	Setting
} from 'obsidian';
import { SessionContext } from '@/utils/types';
import { formatMinutesToDuration } from '@/utils/utils'


interface durationFields {
	hour: HTMLInputElement;
	minute: HTMLInputElement;
}

export class TimeModal extends Modal {

	private timestampStartInput!: HTMLInputElement;
	private timestampStopInput!: HTMLInputElement;
	private durationInputHour!: HTMLInputElement;
	private durationInputMinute!: HTMLInputElement;

	private startTime: Date | undefined;

	constructor(
		app: App,
		private options: SessionContext

	) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;

		// this.setTitle('Create Issue');
		contentEl.empty();

		const form = contentEl.createDiv({ cls: "issue-form font-size-12" });

		if (this.options.mode === "stop" ||
			this.options.mode === "stopAll") {
			const infoText = form.createDiv();
			this.buildStartTimeDisplay(infoText)
		}

		this.buildTimestampField(form);

		this.buildButtons(form);


	}

	onClose() {
		// const { contentEl } = this;
		this.contentEl.empty();
	}

	buildStartTimeDisplay(infoText: HTMLDivElement): void {
		if (this.options.mode === "stop") {
			infoText.addClass("time-modal-secondary");
			infoText.setText(`Session started at:`)
			infoText.createEl("br");
			this.startTime = new Date(this.options.session.startTime);
			const localStartTime = this.getDateTimeLocalValue(this.startTime)

			infoText.appendText(`${localStartTime} (${this.options.session.projectName})`)
		} else if (this.options.mode === "stopAll") {
			infoText.addClass("time-modal-secondary");
			infoText.setText(`Sessions started at:`)

			const tableEl = infoText.createEl('table', {cls: 'summary-section'});

			const tableHeaderEl = tableEl.createEl('thead');
			const headerRowEl = tableHeaderEl.createEl('tr');
			headerRowEl.createEl('th', { text: 'Project' });
			headerRowEl.createEl('th', { text: 'Time' });

			const tableBodyEl = tableEl.createEl('tbody');
			for (const session of this.options.sessions) {
				const row = tableBodyEl.createEl('tr');

				const projectCell = row.createEl('td');
				const timeCell = row.createEl('td');


				projectCell.setText(session.projectName);
				timeCell.setText(this.getDateTimeLocalValue(new Date(session.startTime)))
			}
		} else {
			return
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
		}
	}

	createTimestampField(parent: HTMLElement, mode: "start" | "stop", fillCurrent: boolean = false): HTMLInputElement {
		// mode is whether to create the Start field or the End field
		// this.options.mode is whether the modal window being created is for 

		const fieldDiv = parent.createDiv();
		let labelText: string
		switch (mode) {
			case "start":
				labelText = "Start at"
				break;
			case "stop":
				labelText = "Stop at"
				break;
		}

		fieldDiv.createEl("label", { text: labelText });
		const field = fieldDiv.createEl("input", { type: "datetime-local" });
		if (fillCurrent) {
			field.value = this.getDateTimeLocalValue(new Date());
		}

		if (this.options.mode === "add" && mode === "start") {
			// in Add mode, update this.startTime every time the start timestamp field is updated
			field.addEventListener("change", () => {
				this.startTime = new Date(field.value)
				this.updateDurationFromStopTimestamp()
			})
		}
		if (mode === "stop") {
			// in Stop mode, update this.startTime every time the start timestamp field is updated
			field.addEventListener("change", () => {
				this.updateDurationFromStopTimestamp()
			})
		}

		 return field
	}

	createDurationField(parent: HTMLElement): durationFields | null {
		// duration field only created for "stop" and "add" modes
		if (this.options.mode !== "stop" &&
			this.options.mode !== "add") {
			return null
		}

		const fieldDiv = parent.createDiv();
		fieldDiv.createEl("label", { text: "Duration" });

		const durationDiv = parent.createDiv({ cls: "hour-minute-box" });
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

	private durationStringtoMs(value: string): number | null {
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
	}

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
						switch (this.options.mode) {
							case "start": {
								const timestamp = new Date(this.timestampStartInput.value)
								// Validate there's a value in the field
								if (Number.isNaN(timestamp.getTime())) {
									new Notice("Please enter a valid date and time.");
									return;
								}

								await this.options.onSubmit(timestamp);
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
								
								const sessionStart = new Date(this.options.session.startTime);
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
								await this.options.onSubmit(timestamp);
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
									const sessionStart = new Date(session.startTime);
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
								await this.options.onSubmit(timestamp);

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

								await this.options.onSubmit(startTime, stopTime);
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

	private getDateTimeLocalValue(date: Date): string {
		const year = date.getFullYear();
		const month = String(date.getMonth() + 1).padStart(2, "0");
		const day = String(date.getDate()).padStart(2, "0");
		const hours = String(date.getHours()).padStart(2, "0");
		const minutes = String(date.getMinutes()).padStart(2, "0");

		return `${year}-${month}-${day}T${hours}:${minutes}`;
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
