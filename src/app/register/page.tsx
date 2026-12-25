import { AuthScreen } from "../login/auth-screen";
export default function RegisterPage({searchParams}:{searchParams: Promise<{add?:string;next?:string}>}) {
  return <AuthScreen registration query={searchParams}/>;
}
