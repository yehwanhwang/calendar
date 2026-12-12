// 사용자에게 돌려줄 오류(코드만). 그 밖의 예외는 server_error 로 바뀐다.
export class AppError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
export const fail = (code) => {
  throw new AppError(code);
};
