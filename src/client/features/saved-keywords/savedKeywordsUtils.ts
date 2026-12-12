import type { SortingState } from "@tanstack/react-table";
import type { SavedKeywordsSearch } from "@/types/schemas/keywords";
import type { CsvValue } from "@/client/lib/csv";
import { fromUsd, type Money } from "@/client/lib/money";
import { KEYWORD_RESEARCH_HEADERS } from "@/client/features/keywords/state/keywordControllerActions";
import type { SavedKeywordRow } from "@/types/keywords";
import type { GetSavedKeywordsInput } from "@/types/schemas/keywords";

export const SAVED_KEYWORD_PAGE_SIZES = [50, 100, 250] as const;
export const SAVED_KEYWORD_EXPORT_HEADERS = [
  ...KEYWORD_RESEARCH_HEADERS,
  "Tags",
  "Fetched At",
];

export function savedKeywordExportRow(
  row: SavedKeywordRow,
  money: Money,
): CsvValue[] {
  return [
    row.keyword,
    row.searchVolume ?? "",
    row.cpc == null ? "" : fromUsd(row.cpc, money),
    row.competition ?? "",
    row.keywordDifficulty ?? "",
    row.intent ?? "",
    row.tags.map((tag) => tag.name).join(", "),
    row.fetchedAt ?? "",
  ];
}

export function toSavedKeywordSort(
  value: string | undefined,
): GetSavedKeywordsInput["sort"] {
  if (
    value === "keyword" ||
    value === "searchVolume" ||
    value === "cpc" ||
    value === "competition" ||
    value === "keywordDifficulty" ||
    value === "fetchedAt"
  ) {
    return value;
  }
  return "createdAt";
}

export function formatSavedKeywordNumber(value: number | null | undefined) {
  if (value == null) return "-";
  return new Intl.NumberFormat().format(value);
}

export function formatSavedKeywordDate(value: string | null | undefined) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString();
}

export function sortingFromSearch(search: SavedKeywordsSearch): SortingState {
  const sort = search.sort ?? "fetchedAt";
  if (sort === "createdAt") return [];
  return [{ id: sort, desc: (search.order ?? "desc") === "desc" }];
}
