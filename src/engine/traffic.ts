// What an ordinary day on the simulated network looks like. No rule may react to any of it.
import {
  AES, USERS, connection, logon, pick, processStart, scriptText, serviceTicket,
  type Draft,
} from './network';

const WORKSTATIONS = ['WS-01', 'WS-02', 'WS-03'] as const;
const EXPLORER = 'C:\\Windows\\explorer.exe';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OFFICE = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\';
const OFFICE_PROGRAMS = [
  { name: 'Excel', file: 'EXCEL.EXE' },
  { name: 'Word', file: 'WINWORD.EXE' },
  { name: 'Outlook', file: 'OUTLOOK.EXE' },
];
const DISK_SCRIPT = 'Get-Volume | Where-Object SizeRemaining -lt 20GB | Format-Table DriveLetter, SizeRemaining';

type Maker = (time: number, user: string, desk: (typeof WORKSTATIONS)[number]) => Draft;

const KINDS: Maker[] = [
  (time, user, desk) => ({
    ...logon(time, 'FS01', desk, user, 'Kerberos'),
    says: `${user} opens a shared folder`, from: desk, to: 'FS01',
  }),
  (time, user, desk) => ({
    ...logon(time, 'SQL01', desk, user, 'Kerberos'),
    says: `${user} connects to the database`, from: desk, to: 'SQL01',
  }),
  (time, user, desk) => ({
    ...connection(time, desk, user, EDGE, { ip: '192.0.2.25', port: '443' }),
    says: `${user} opens a web page`, from: desk, to: 'NET',
  }),
  (time, user, desk) => ({
    ...serviceTicket(time, desk, user, 'FS01$', AES),
    says: `${user} gets a ticket for the file server`, from: desk, to: 'DC01',
  }),
  (time, user, desk) => ({
    ...logon(time, 'DC01', desk, user, 'Kerberos'),
    says: `${user} logs on`, from: desk, to: 'DC01',
  }),
  (time) => {
    const server = pick(['FS01', 'SQL01'] as const);
    return { ...scriptText(time, server, DISK_SCRIPT), says: 'A script checks free disk space', to: server };
  },
  (time, user, desk) => ({
    ...serviceTicket(time, desk, user, 'svc_sql', AES),
    says: `${user} gets a ticket for the database`, from: desk, to: 'DC01',
  }),
  (time, user, desk) => {
    const { name, file } = pick(OFFICE_PROGRAMS);
    const image = OFFICE + file;
    return {
      ...processStart(time, desk, user, { image, commandLine: `"${image}"`, parent: EXPLORER }),
      says: `${user} starts ${name}`, to: desk,
    };
  },
];

/** Every kind once per round. `turn` says where in the round to go on. */
export function normalEvent(time: number, turn: number): Draft {
  return KINDS[turn % KINDS.length](time, pick(USERS), pick(WORKSTATIONS));
}
