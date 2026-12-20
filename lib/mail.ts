export interface MailSource {
  candidates(member: string): { subject: string; title: string; location: string; time: string }[];
}
export const demoMail: MailSource = {
  candidates: () => [
    { subject: "바다 호텔 예약 확인 · 예시", title: "제주 체크인", location: "바다 호텔", time: "15:00" },
  ],
};
