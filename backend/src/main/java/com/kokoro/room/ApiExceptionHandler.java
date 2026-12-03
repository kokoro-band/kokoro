package com.kokoro.room;

import com.kokoro.room.project.FurniturePlacementException;
import com.kokoro.room.project.InvalidRoomException;
import com.kokoro.room.project.LayoutIntentException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail invalidRequest() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST,
                "요청의 필수 항목과 입력 형식을 확인해 주세요.");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ProblemDetail uploadTooLarge() {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONTENT_TOO_LARGE, "도면은 15MiB 이하여야 합니다.");
    }

    @ExceptionHandler(InvalidRoomException.class)
    public ProblemDetail invalidRoom(InvalidRoomException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
        problem.setProperty("code", "INVALID_ROOM");
        problem.setProperty("violations", exception.violations());
        return problem;
    }

    @ExceptionHandler(FurniturePlacementException.class)
    public ProblemDetail furniturePlacement(FurniturePlacementException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
        problem.setProperty("code", exception.code());
        problem.setProperty("furnitureIds", exception.furnitureIds());
        if (exception.wallId() != null) problem.setProperty("wallId", exception.wallId());
        if (exception.openingId() != null) problem.setProperty("openingId", exception.openingId());
        return problem;
    }

    @ExceptionHandler(LayoutIntentException.class)
    public ProblemDetail layoutIntent(LayoutIntentException exception) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
        problem.setProperty("code", exception.code());
        return problem;
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ProblemDetail handle(ResponseStatusException exception) {
        return ProblemDetail.forStatusAndDetail(exception.getStatusCode(), exception.getReason());
    }
}
