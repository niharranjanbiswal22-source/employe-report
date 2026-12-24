import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { BRAND } from '@/constants/branding';
import { getLocalDateStr } from '@/lib/validation';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseIsoDate(dateStr?: string | null): Date | null {
  if (!dateStr) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return null;
  return dt;
}

interface DatePickerModalProps {
  visible: boolean;
  value: string;
  maxDate?: string; // YYYY-MM-DD (defaults to today)
  onSelect: (dateStr: string) => void;
  onClose: () => void;
  title?: string;
}

export const DatePickerModal: React.FC<DatePickerModalProps> = ({
  visible,
  value,
  maxDate,
  onSelect,
  onClose,
  title = 'Select Report Date',
}) => {
  const effectiveMaxStr = maxDate ?? getLocalDateStr();
  const maxDateObj = useMemo(
    () => parseIsoDate(effectiveMaxStr) ?? new Date(),
    [effectiveMaxStr]
  );

  const initialMonth = useMemo(() => {
    const parsed = parseIsoDate(value);
    const base = parsed && getLocalDateStr(parsed) <= effectiveMaxStr ? parsed : maxDateObj;
    return new Date(base.getFullYear(), base.getMonth(), 1);
  }, [value, effectiveMaxStr, maxDateObj]);

  const [viewYear, setViewYear] = useState(initialMonth.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialMonth.getMonth());

  useEffect(() => {
    if (visible) {
      setViewYear(initialMonth.getFullYear());
      setViewMonth(initialMonth.getMonth());
    }
  }, [visible, initialMonth]);

  const canGoNext =
    viewYear < maxDateObj.getFullYear() ||
    (viewYear === maxDateObj.getFullYear() && viewMonth < maxDateObj.getMonth());

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canGoNext) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ key: string; day: number | null; iso?: string }> = [];

    for (let i = 0; i < firstDayOfWeek; i += 1) {
      cells.push({ key: `empty-${i}`, day: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ key: `${viewYear}-${mm}-${dd}`, day: d, iso: `${viewYear}-${mm}-${dd}` });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ key: `pad-${cells.length}`, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const yesterdayStr = useMemo(() => {
    const y = new Date(maxDateObj.getFullYear(), maxDateObj.getMonth(), maxDateObj.getDate() - 1);
    return getLocalDateStr(y);
  }, [maxDateObj]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
              <X size={20} color={BRAND.colors.navy} />
            </Pressable>
          </View>

          <Text style={styles.subtitle}>
            Select today or a past date. Future dates are disabled.
          </Text>

          <View style={styles.quickRow}>
            <Pressable
              onPress={() => {
                onSelect(effectiveMaxStr);
                onClose();
              }}
              style={[styles.quickChip, value === effectiveMaxStr && styles.quickChipActive]}
            >
              <Text
                style={[styles.quickText, value === effectiveMaxStr && styles.quickTextActive]}
              >
                Today ({effectiveMaxStr})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                onSelect(yesterdayStr);
                onClose();
              }}
              style={[styles.quickChip, value === yesterdayStr && styles.quickChipActive]}
            >
              <Text style={[styles.quickText, value === yesterdayStr && styles.quickTextActive]}>
                Yesterday
              </Text>
            </Pressable>
          </View>

          <View style={styles.monthBar}>
            <Pressable onPress={handlePrevMonth} style={styles.navBtn} hitSlop={8}>
              <ChevronLeft size={20} color={BRAND.colors.navy} />
            </Pressable>
            <Text style={styles.monthLabel}>
              {MONTHS[viewMonth]} {viewYear}
            </Text>
            <Pressable
              onPress={handleNextMonth}
              disabled={!canGoNext}
              style={[styles.navBtn, !canGoNext && styles.navBtnDisabled]}
              hitSlop={8}
            >
              <ChevronRight size={20} color={canGoNext ? BRAND.colors.navy : '#CBD5E1'} />
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAYS.map((w) => (
              <Text key={w} style={styles.weekText}>
                {w}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {calendarCells.map((cell) => {
              if (!cell.day || !cell.iso) {
                return <View key={cell.key} style={styles.dayCell} />;
              }
              const isFuture = cell.iso > effectiveMaxStr;
              const isSelected = cell.iso === value;
              const isToday = cell.iso === effectiveMaxStr;

              return (
                <Pressable
                  key={cell.key}
                  disabled={isFuture}
                  onPress={() => {
                    onSelect(cell.iso!);
                    onClose();
                  }}
                  style={({ pressed }) => [
                    styles.dayCell,
                    styles.dayButton,
                    isToday && !isSelected && styles.dayToday,
                    isSelected && styles.daySelected,
                    isFuture && styles.dayDisabled,
                    pressed && !isFuture && styles.dayPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.dayText,
                      isToday && !isSelected && styles.dayTodayText,
                      isSelected && styles.daySelectedText,
                      isFuture && styles.dayDisabledText,
                    ]}
                  >
                    {cell.day}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  sheet: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    shadowColor: '#0F172A',
    shadowOpacity: 0.2,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: BRAND.colors.navy,
  },
  closeBtn: {
    padding: 4,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
  },
  subtitle: {
    fontSize: 12,
    color: BRAND.colors.textMuted,
    marginTop: 4,
    marginBottom: 12,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    backgroundColor: '#F8FAFC',
  },
  quickChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
  quickText: {
    fontSize: 12,
    fontWeight: '700',
    color: BRAND.colors.navy,
  },
  quickTextActive: {
    color: '#2563EB',
  },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BRAND.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  navBtnDisabled: {
    backgroundColor: '#F8FAFC',
    opacity: 0.55,
  },
  monthLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: BRAND.colors.navy,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekText: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  dayButton: {
    borderRadius: 10,
  },
  dayToday: {
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  daySelected: {
    backgroundColor: '#2563EB',
  },
  dayDisabled: {
    opacity: 0.35,
  },
  dayPressed: {
    backgroundColor: '#DBEAFE',
  },
  dayText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  dayTodayText: {
    color: '#2563EB',
  },
  daySelectedText: {
    color: '#FFFFFF',
  },
  dayDisabledText: {
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
});
