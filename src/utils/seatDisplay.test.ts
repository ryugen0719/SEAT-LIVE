import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterRosterEntries,
  formatSeatPosition,
  splitStudentName,
} from './seatDisplay';

test('splitStudentName splits space-separated Japanese full names cleanly into 2 lines', () => {
  assert.deepEqual(splitStudentName('佐々木 陽葵'), {
    primary: '佐々木',
    secondary: '陽葵',
  });
  assert.deepEqual(splitStudentName('高橋　蓮'), {
    primary: '高橋',
    secondary: '蓮',
  });
});

test('splitStudentName keeps short single tokens on one line and splits long continuous tokens', () => {
  assert.deepEqual(splitStudentName('佐藤蓮'), {
    primary: '佐藤蓮',
    secondary: null,
  });
  assert.deepEqual(splitStudentName('佐々木陽葵'), {
    primary: '佐々木',
    secondary: '陽葵',
  });
  assert.deepEqual(splitStudentName(''), {
    primary: '',
    secondary: null,
  });
});

test('formatSeatPosition produces 1-based column and row position text', () => {
  assert.equal(formatSeatPosition(0, 0), '左から1列目・前から1番目');
  assert.equal(formatSeatPosition(3, 5), '左から6列目・前から4番目');
});

test('filterRosterEntries matches by student number, full-width digits, or compact name', () => {
  const roster = [
    { studentId: 's1', studentNumber: 1, displayName: '佐藤 陽翔' },
    { studentId: 's2', studentNumber: 12, displayName: '佐々木 陽葵' },
    { studentId: 's3', studentNumber: 25, displayName: '鈴木 結菜' },
  ];

  assert.deepEqual(
    filterRosterEntries(roster, '').map((r) => r.studentId),
    ['s1', 's2', 's3'],
  );
  assert.deepEqual(
    filterRosterEntries(roster, '12').map((r) => r.studentId),
    ['s2'],
  );
  assert.deepEqual(
    filterRosterEntries(roster, '２５').map((r) => r.studentId),
    ['s3'],
  );
  assert.deepEqual(
    filterRosterEntries(roster, '佐々木陽').map((r) => r.studentId),
    ['s2'],
  );
});
