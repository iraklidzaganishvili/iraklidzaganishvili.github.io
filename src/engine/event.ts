// Small helpers for changing an event. They run on the page and never change the event they get.
import type { LogEvent } from './types';

/** All fields a visitor can edit. The event ID comes first, as in the Windows event viewer. */
export function fieldsOf(event: LogEvent): [name: string, value: string][] {
  return [['EventID', String(event.eventId)], ...event.fields];
}

export function withField(event: LogEvent, name: string, value: string): LogEvent {
  if (name === 'EventID') return { ...event, eventId: Number(value) || 0 };
  return { ...event, fields: event.fields.map(([key, old]) => [key, key === name ? value : old]) };
}

/** The same event at another moment, for example the moment it arrives on screen. */
export function atTime(event: LogEvent, time: number): LogEvent {
  return { ...withField(event, 'UtcTime', sysmonTime(time)), time };
}

/** Sysmon repeats the time in a field of its own, without the T and the Z. */
export function sysmonTime(time: number): string {
  return new Date(time).toISOString().replace('T', ' ').replace('Z', '');
}
