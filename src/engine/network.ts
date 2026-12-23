// The simulated network: its machines, its users, and one builder per kind of Windows event.
// All of it is made up: example.com names, private and documentation addresses, invented people.
import type { WinEvent } from '../winstride/modules/security/shared/types';
import { sysmonTime } from './event';
import type { HostId, Log, LogEvent } from './types';

export const ADDRESS: Record<HostId, string> = {
  'WS-01': '10.0.20.11',
  'WS-02': '10.0.20.12',
  'WS-03': '10.0.20.13',
  LAPTOP: '10.0.20.66',
  DC01: '10.0.10.10',
  DC02: '10.0.10.11',
  FS01: '10.0.10.21',
  SQL01: '10.0.10.31',
  NET: '192.0.2.80',
};
export const USERS = ['a.ward', 'b.cole', 'd.hart', 'e.novak', 'j.reyes', 'k.stone', 'l.park', 'm.frost'];
export const SERVICES = ['svc_sql', 'svc_backup', 'svc_web', 'svc_print', 'svc_crm', 'svc_reports'];

const DOMAIN = 'EXAMPLE';
const DNS_NAME = 'example.com';
const DOMAIN_SID = 'S-1-5-21-1004336348-1177238915-682003330-';

/** A builder's result. Id and list of tried rules are added when the event is handed out. */
export type Draft = Omit<LogEvent, 'id' | 'tried'>;
/** What a builder leaves open: the words, and the route for the drawing. */
export type Story = Pick<LogEvent, 'says' | 'tag' | 'from' | 'to'>;
type RawEvent = Omit<Draft, keyof Story>;

const CHANNELS: Record<Log, { channel: string; provider: string; guid: string }> = {
  security: {
    channel: 'Security',
    provider: 'Microsoft-Windows-Security-Auditing',
    guid: '{54849625-5478-4994-a5ba-3e3b0328c30d}',
  },
  sysmon: {
    channel: 'Microsoft-Windows-Sysmon/Operational',
    provider: 'Microsoft-Windows-Sysmon',
    guid: '{5770385f-c22a-43e0-bf4c-06f5698ffbd9}',
  },
  powershell: {
    channel: 'Microsoft-Windows-PowerShell/Operational',
    provider: 'Microsoft-Windows-PowerShell',
    guid: '{a0c1853b-5c40-4b15-8766-3cf1c58f985a}',
  },
};

/** The shape WinStride's agent stores: the event XML turned into JSON. The engine sees only this. */
export function toWinEvent(event: LogEvent): WinEvent {
  const { channel, provider, guid } = CHANNELS[event.log];
  const computer = `${event.host}.${DNS_NAME}`;
  const time = new Date(event.time).toISOString();
  return {
    id: event.id,
    eventId: event.eventId,
    logName: channel,
    machineName: computer,
    level: 'Information',
    pid: 640,
    timeCreated: time,
    eventData: {
      Event: {
        System: {
          Provider: { '@Name': provider, '@Guid': guid },
          EventID: String(event.eventId),
          Channel: channel,
          Computer: computer,
          TimeCreated: { '@SystemTime': time },
          Execution: { '@ProcessID': '640', '@ThreadID': '712' },
        },
        EventData: { Data: event.fields.map(([name, value]) => ({ '@Name': name, '#text': value })) },
      },
    },
  };
}

function raw(log: Log, eventId: number, host: HostId, time: number, data: Record<string, string>): RawEvent {
  return { log, eventId, host, time, fields: Object.entries(data) };
}

/* ---- values that differ from event to event ---- */

export const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const between = (low: number, count: number) => low + Math.floor(Math.random() * count);
const port = () => String(between(49700, 9000));
/** The number of a logon session. Everything done in that session carries it. */
export const logonId = () => '0x' + between(0x3a0000, 0xfffff).toString(16);
const guid = () => `{${crypto.randomUUID().toUpperCase()}}`;

/** A running program. Sysmon names it in every event about it. */
export interface Process {
  guid: string;
  id: string;
}
/** Windows only gives out process ids that are multiples of four. */
export const newProcess = (): Process => ({ guid: guid(), id: String(4 * between(750, 1500)) });

/** The last part of a SID is a number that each account of the domain has for itself. */
const ACCOUNTS = ['DC02$', 'FS01$', ...USERS, ...SERVICES];
export const sidOf = (account: string) => DOMAIN_SID + (1103 + ACCOUNTS.indexOf(account));

/* ---- Security log ---- */

/** 4624: someone logged on over the network. */
export function logon(
  time: number,
  host: HostId,
  from: HostId,
  user: string,
  how: 'Kerberos' | 'NTLM',
  session = logonId(),
): RawEvent {
  const ntlm = how === 'NTLM';
  return raw('security', 4624, host, time, {
    SubjectUserSid: 'S-1-0-0',
    SubjectUserName: '-',
    SubjectDomainName: '-',
    SubjectLogonId: '0x0',
    TargetUserSid: sidOf(user),
    TargetUserName: user,
    TargetDomainName: DOMAIN,
    TargetLogonId: session,
    LogonType: '3',
    LogonProcessName: ntlm ? 'NtLmSsp ' : 'Kerberos',
    AuthenticationPackageName: how,
    WorkstationName: ntlm ? from : '-',
    LogonGuid: ntlm ? '{00000000-0000-0000-0000-000000000000}' : guid(),
    TransmittedServices: '-',
    LmPackageName: ntlm ? 'NTLM V2' : '-',
    KeyLength: '0',
    ProcessId: '0x0',
    ProcessName: '-',
    IpAddress: ADDRESS[from],
    IpPort: port(),
    ImpersonationLevel: '%%1833',
    ElevatedToken: '%%1843',
  });
}

/** 4625: a logon failed because the password was wrong. */
export function failedLogon(time: number, host: HostId, from: HostId, user: string): RawEvent {
  return raw('security', 4625, host, time, {
    SubjectUserSid: 'S-1-0-0',
    SubjectUserName: '-',
    SubjectDomainName: '-',
    SubjectLogonId: '0x0',
    TargetUserSid: 'S-1-0-0',
    TargetUserName: user,
    TargetDomainName: DOMAIN,
    Status: '0xc000006d',
    FailureReason: '%%2313',
    SubStatus: '0xc000006a',
    LogonType: '3',
    LogonProcessName: 'NtLmSsp ',
    AuthenticationPackageName: 'NTLM',
    WorkstationName: 'DESKTOP-7Q2K',
    TransmittedServices: '-',
    LmPackageName: '-',
    KeyLength: '0',
    ProcessId: '0x0',
    ProcessName: '-',
    IpAddress: ADDRESS[from],
    IpPort: port(),
  });
}

/** Encryption types of a Kerberos ticket: RC4 is old and easy to crack offline. */
export const RC4 = '0x17';
export const AES = '0x12';

/** 4769: someone asked the domain controller for a ticket to a service. */
export function serviceTicket(time: number, from: HostId, user: string, service: string, encryption: string): RawEvent {
  return raw('security', 4769, 'DC01', time, {
    TargetUserName: `${user}@EXAMPLE.COM`,
    TargetDomainName: 'EXAMPLE.COM',
    ServiceName: service,
    ServiceSid: sidOf(service),
    TicketOptions: '0x40810000',
    TicketEncryptionType: encryption,
    IpAddress: `::ffff:${ADDRESS[from]}`,
    IpPort: port(),
    Status: '0x0',
    LogonGuid: guid(),
    TransmittedServices: '-',
  });
}

/** The three rights that together let an account copy every password hash of a domain. */
export const REPLICATION_RIGHTS = [
  { name: 'Get-Changes', guid: '{1131f6aa-9c07-11d1-f79f-00c04fc2dcd2}' },
  { name: 'Get-Changes-All', guid: '{1131f6ad-9c07-11d1-f79f-00c04fc2dcd2}' },
  { name: 'Get-Changes-In-Filtered-Set', guid: '{89e95b76-444d-4c62-991a-0facbeda640c}' },
];

/** 4662: someone used a right on an object in Active Directory. */
export function directoryAccess(time: number, user: string, rightGuid: string, session = logonId()): RawEvent {
  return raw('security', 4662, 'DC01', time, {
    SubjectUserSid: sidOf(user),
    SubjectUserName: user,
    SubjectDomainName: DOMAIN,
    SubjectLogonId: session,
    ObjectServer: 'DS',
    ObjectType: '%{19195a5b-6da0-11d0-afd3-00c04fd930c9}',
    ObjectName: '%{c5f3b0a2-52c6-4b1e-9d5b-0e7a7c1f5b21}',
    OperationType: 'Object Access',
    HandleId: '0x0',
    AccessList: '%%7688',
    AccessMask: '0x100',
    Properties: `%%7688 ${rightGuid} {19195a5b-6da0-11d0-afd3-00c04fd930c9}`,
    AdditionalInfo: '-',
    AdditionalInfo2: '',
  });
}

/* ---- Sysmon and PowerShell logs ---- */

/** Sysmon 1: a program started. */
export function processStart(
  time: number,
  host: HostId,
  user: string,
  program: { image: string; commandLine: string; parent: string },
  process = newProcess(),
): RawEvent {
  return raw('sysmon', 1, host, time, {
    RuleName: '-',
    UtcTime: sysmonTime(time),
    ProcessGuid: process.guid,
    ProcessId: process.id,
    Image: program.image,
    CommandLine: program.commandLine,
    CurrentDirectory: `C:\\Users\\${user}\\`,
    User: `${DOMAIN}\\${user}`,
    IntegrityLevel: 'Medium',
    ParentImage: program.parent,
    ParentCommandLine: program.parent,
  });
}

/** Sysmon 3: a program opened a network connection. */
export function connection(
  time: number,
  host: HostId,
  user: string,
  image: string,
  target: { ip: string; port: string },
  process = newProcess(),
): RawEvent {
  return raw('sysmon', 3, host, time, {
    RuleName: '-',
    UtcTime: sysmonTime(time),
    ProcessGuid: process.guid,
    ProcessId: process.id,
    Image: image,
    User: `${DOMAIN}\\${user}`,
    Protocol: 'tcp',
    Initiated: 'true',
    SourceIp: ADDRESS[host],
    SourceHostname: `${host}.${DNS_NAME}`,
    SourcePort: port(),
    DestinationIp: target.ip,
    DestinationHostname: '-',
    DestinationPort: target.port,
  });
}

/** PowerShell 4104: the text of a script, as PowerShell itself read it. */
export function scriptText(time: number, host: HostId, text: string): RawEvent {
  return raw('powershell', 4104, host, time, {
    MessageNumber: '1',
    MessageTotal: '1',
    ScriptBlockText: text,
    ScriptBlockId: crypto.randomUUID(),
    Path: '',
  });
}
