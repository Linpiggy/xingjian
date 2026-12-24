import type { TripRequest } from "@/lib/schema";
import { addDays, todayInShanghai } from "@/lib/time";

/** 未填写的需求项使用的默认值：明天出发、两人三天、节奏适中 */
export function defaultRequest(): TripRequest {
  return {
    city: "",
    startDate: addDays(todayInShanghai(), 1),
    days: 3,
    travelers: 2,
    travelerType: "couple",
    budgetPerPerson: null,
    pace: "balanced",
    interests: ["历史文化", "地道美食"],
    mustSee: "",
    foodPreference: "",
    notes: "",
    accessibility: false,
    arrivalTime: null,
    departureTime: null,
    hotelName: "",
    origin: "",
  };
}
