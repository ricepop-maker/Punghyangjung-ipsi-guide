import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 지금은 서버가 필요한 기능(서버 액션, API 라우트, 동적 라우트)이 없고
  // 인증·데이터는 전부 Firebase 클라이언트 SDK로 처리하므로 정적 export로 배포합니다.
  // 서버 기능이 필요해지면 Firebase Web Frameworks(Cloud Run) 연동으로 전환하세요.
  output: "export",
};

export default nextConfig;
