package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"github.com/robalb/morsechat/internal/auth"
	"github.com/robalb/morsechat/internal/db"
	"github.com/robalb/morsechat/internal/validation"
)

type ServeUserInfo_req struct {
	Username string `json:"username" validate:"required,min=3,max=20"`
}
type ServeUserInfo_ok struct {
	Username              string   `json:"username"`
	Callsign              string   `json:"callsign"`
	LastOnlineTimestamp   int64    `json:"last_online_timestamp"`
	RegistrationTimestamp int64    `json:"registration_timestamp"`
	MetUsers              int64    `json:"met_users"`
	MetCountries          []string `json:"met_countries"`
}

func userInfoResponse(user db.User) ServeUserInfo_ok {
	return ServeUserInfo_ok{
		Username:              user.Username,
		Callsign:              user.Callsign,
		LastOnlineTimestamp:   user.LastOnlineTimestamp,
		RegistrationTimestamp: user.RegistrationTimestamp,
		MetUsers:              412,
		MetCountries: []string{
			"GB", "IE", "FR", "DE", "NL", "BE", "ES", "PT", "IT", "CH", "AT", "PL",
			"CZ", "SE", "NO", "FI", "DK", "GR", "RO", "UA", "RU", "TR", "US", "CA",
			"MX", "BR", "AR", "CL", "ZA", "MA", "EG", "IN", "JP", "AU", "NZ", "ID",
			"CN",
		},
	}
}

func ServeUserInfo(
	logger *log.Logger,
	dbReadPool *sql.DB,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {

		var req ServeUserInfo_req
		if err := validation.Bind(w, r, &req); err != nil {
			//Error response is already set by Bind
			return
		}

		queries := db.New(dbReadPool)
		res, err := queries.GetUser(r.Context(), req.Username)

		if errors.Is(err, sql.ErrNoRows) {
			validation.RespondError(w, "user_not_found", "", http.StatusNotFound)
			return
		}
		if err != nil {
			validation.RespondError(w, "Query failed", "", http.StatusInternalServerError)
			logger.Printf("ServeUserInfo: query error: %v", err.Error())
			return
		}

		validation.RespondOk(w, userInfoResponse(res))
	}
}

func ServeMe(
	logger *log.Logger,
	dbReadPool *sql.DB,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {

		jwtData, err := auth.GetJwtData(r.Context())
		if err != nil {
			validation.RespondError(w, "session error", "", http.StatusInternalServerError)
			logger.Printf("ServeRegister: jwt data error: %v", err.Error())
			return
		}

		queries := db.New(dbReadPool)
		res, err := queries.GetUserFromId(r.Context(), jwtData.UserId)

		if err != nil {
			validation.RespondError(w, "Query failed", "", http.StatusInternalServerError)
			logger.Printf("ServeMe: query error: %v", err.Error())
			return
		}

		validation.RespondOk(w, userInfoResponse(res))
	}
}

func ServeUpdateSettings(
	logger *log.Logger,
	dbReadPool *sql.DB,
	dbWritePool *sql.DB,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {
		var reqData Settings
		if err := validation.Bind(w, r, &reqData); err != nil {
			//Error response is already set by Bind
			return
		}

		encodedConfig, _ := json.Marshal(reqData)

		currentJwtData, err := auth.GetJwtData(r.Context())
		if err != nil {
			logger.Printf("ServeUpdateSettings: session error: %v", err.Error())
			validation.RespondError(w, "Session error", "", http.StatusInternalServerError)
			return
		}

		queries := db.New(dbWritePool)
		_, err = queries.UpdateSettings(r.Context(), db.UpdateSettingsParams{
			ID:       currentJwtData.UserId,
			Settings: string(encodedConfig),
		})
		if err != nil {
			validation.RespondError(w, "Query failed", "", http.StatusInternalServerError)
			logger.Printf("ServeUpdateSettings: query error: %v", err.Error())
			return
		}
		resp := OkResponse{
			Ok: "ok",
		}
		validation.RespondOk(w, resp)
	}
}
