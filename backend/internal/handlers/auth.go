package handlers

import (
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"

	"github.com/go-chi/jwtauth/v5"
	"github.com/mattn/go-sqlite3"
	"github.com/robalb/morsechat/internal/argon2id"
	"github.com/robalb/morsechat/internal/auth"
	"github.com/robalb/morsechat/internal/config"
	"github.com/robalb/morsechat/internal/db"
	deviceid "github.com/robalb/morsechat/internal/godeviceid"
	"github.com/robalb/morsechat/internal/morse"
	"github.com/robalb/morsechat/internal/validation"
)

type RegisterData struct {
	Username string `json:"username" validate:"required,min=3,max=20"`
	Password string `json:"password" validate:"required,min=8,max=255"`
	Callsign string `json:"callsign" validate:"required,min=4,max=10"`
}

func ServeRegister(
	logger *log.Logger,
	tokenAuth *jwtauth.JWTAuth,
	dbReadPool *sql.DB,
	dbWritePool *sql.DB,
	deviceIdConfig *deviceid.Config,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {

		var regData RegisterData
		if err := validation.Bind(w, r, &regData); err != nil {
			//Error response is already set by Bind
			return
		}

		device, err := deviceid.New(deviceIdConfig, r)
		if err != nil {
			validation.RespondError(w, "internal error", "", http.StatusInternalServerError)
			logger.Printf("ServeWsInit: deviceID error: %v", err.Error())
			return
		}

		countryCode, ok := morse.ParseCallsign(regData.Callsign)
		if !ok {
			validation.RespondError(w, "Invalid callsign", "", http.StatusBadRequest)
			return
		}

		//fail if already logged
		currentJwtData, err := auth.GetJwtData(r.Context())
		if err == nil && !currentJwtData.IsAnonymous && currentJwtData.UserId != 0 {
			validation.RespondError(w, "Already logged in", "", http.StatusBadRequest)
			return
		}

		// fail if bad device
		if device.IsBad {
			validation.RespondError(w, "Invalid callsign", "", http.StatusBadRequest)
			logger.Printf("ServeRegister: (%s) bad device registration stopped", device.Id)
			return
		}

		hash, err := argon2id.CreateHash(regData.Password, argon2id.DefaultParams)
		if err != nil {
			validation.RespondError(w, "User registration failed", "", http.StatusInternalServerError)
			logger.Printf("ServeRegister: password hash error: %v", err.Error())
			return
		}

		queries := db.New(dbWritePool)
		res, err := queries.CreateUser(r.Context(), db.CreateUserParams{
			Username:            regData.Username,
			Password:            hash,
			Callsign:            regData.Callsign,
			Country:             countryCode,
			RegistrationSession: device.Id,
		})
		if sqliteErr, ok := err.(sqlite3.Error); ok {
			if sqliteErr.Code == sqlite3.ErrConstraint {
				if strings.Contains(sqliteErr.Error(), "username") {
					validation.RespondError(w, "username_taken", "", http.StatusBadRequest)
					return
				} else if strings.Contains(sqliteErr.Error(), "callsign") {
					validation.RespondError(w, "callsign_taken", "", http.StatusBadRequest)
					return
				}
			}
		}
		if err != nil {
			validation.RespondError(w, "User registration failed", "", http.StatusBadRequest)
			logger.Printf("ServeRegister: query error: %v", err.Error())
			return
		}
		id, err := res.LastInsertId()
		if err != nil {
			validation.RespondError(w, "User registration failed", "", http.StatusBadRequest)
			logger.Printf("ServeRegister: query id error: %v", err.Error())
			return
		}

		// audit events
		device.SetUniqueIdentity(regData.Username)

		jwtData := auth.JwtData{
			UserId:      id,
			IsAnonymous: false,
			IsAdmin:     false,
			IsModerator: false,
			Username:    regData.Username,
			Callsign:    regData.Callsign,
		}
		err = auth.SetJwtCookie(w, tokenAuth, jwtData)
		if err != nil {
			validation.RespondError(w, "Session creation error", "", http.StatusInternalServerError)
			logger.Printf("ServeRegister: Jwt creation error: %v", err.Error())
			return
		}
		validation.RespondOk(w, AuthResponse{
			Version:     config.Version,
			IsAnonymous: jwtData.IsAnonymous,
			IsAdmin:     jwtData.IsAdmin,
			IsModerator: jwtData.IsModerator,
			Username:    jwtData.Username,
			Callsign:    jwtData.Callsign,
			Country:     countryCode,
			Settings:    nil,
		})
	}
}

/*
If the user is not logged this endpoints acts as a sort of
anonymous login, setting a cookie with limited credentials
that allows a connection to the websocket
*/
func ServeSessInit(
	logger *log.Logger,
	tokenAuth *jwtauth.JWTAuth,
	dbReadPool *sql.DB,
	deviceIdConfig *deviceid.Config,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {

		device, err := deviceid.New(deviceIdConfig, r)
		if err != nil {
			validation.RespondError(w, "internal error", "", http.StatusInternalServerError)
			logger.Printf("ServeSessInit: deviceID error: %v", err.Error())
			return
		}
		//If the user already has a session, just return the session data,
		//But don't set any jwt cokie.
		currentJwtData, err := auth.GetJwtData(r.Context())
		var res db.User
		//get user settings and country from the db if the user is not anonymous
		if err == nil && !currentJwtData.IsAnonymous {
			res, err = db.New(dbReadPool).GetUserFromId(r.Context(), currentJwtData.UserId)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				validation.RespondError(w, "Data query error", "", http.StatusBadRequest)
				logger.Printf("ServeSessInit: data query error: %v", err.Error())
				return
			}
		}
		if err == nil {
			var responseSettings *Settings = nil
			responseCountry := "us"
			if !currentJwtData.IsAnonymous {
				//update the device metadata, and handle banned user
				device.SetUniqueIdentity(res.Username)
				if res.IsBanned != 0 {
					//silently curse this device.
					//this is likely a redundant operation:
					//It's likely that the unique identity was already banned,
					//and by calling SetUniqueIdentity we propagated the ban.
					device.SetBanned()
				}

				responseCountry = res.Country
				if res.Settings != "" {
					var userSettings Settings
					if err := json.Unmarshal([]byte(res.Settings), &userSettings); err != nil {
						logger.Printf("ServeSessInit: json settings unmarshal failed: %v", err.Error())
					} else {
						responseSettings = &userSettings
					}
				}
			}

			validation.RespondOk(w, AuthResponse{
				Version:     config.Version,
				IsAnonymous: currentJwtData.IsAnonymous,
				IsAdmin:     currentJwtData.IsAdmin,
				IsModerator: currentJwtData.IsModerator,
				Username:    currentJwtData.Username,
				Callsign:    currentJwtData.Callsign,
				Country:     responseCountry,
				Settings:    responseSettings,
			})
			return
		}

		//create an anonymous session
		country := morse.GetVisitorCountry(r)
		callsign, err := morse.GenerateAnonCallsign(country)
		if err != nil {
			validation.RespondError(w, "Random user creation error", "", http.StatusInternalServerError)
			logger.Printf("ServeSessInit: Random user creation error: %v", err.Error())
			return
		}
		jwtData := auth.JwtData{
			UserId:      0,
			IsAnonymous: true,
			IsAdmin:     false,
			IsModerator: false,
			Username:    "",
			Callsign:    callsign,
		}
		err = auth.SetJwtCookie(w, tokenAuth, jwtData)
		if err != nil {
			validation.RespondError(w, "Session creation error", "", http.StatusInternalServerError)
			logger.Printf("ServeSessInit: Jwt creation error: %v", err.Error())
			return
		}
		validation.RespondOk(w, AuthResponse{
			Version:     config.Version,
			IsAnonymous: jwtData.IsAnonymous,
			IsAdmin:     jwtData.IsAdmin,
			IsModerator: jwtData.IsModerator,
			Username:    jwtData.Username,
			Callsign:    jwtData.Callsign,
			Country:     country,
			Settings:    nil,
		})
	}
}

// Similar to serveSessInit, this endpoint
// will overwrite the current jwt with an anonymous jwt
func ServeLogout(
	logger *log.Logger,
	tokenAuth *jwtauth.JWTAuth,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {

		country := morse.GetVisitorCountry(r)
		callsign, err := morse.GenerateAnonCallsign(country)
		if err != nil {
			validation.RespondError(w, "Random user creation error", "", http.StatusInternalServerError)
			logger.Printf("ServeLogout: Random user creation error: %v", err.Error())
			return
		}
		jwtData := auth.JwtData{
			UserId:      0,
			IsAnonymous: true,
			IsAdmin:     false,
			IsModerator: false,
			Username:    "",
			Callsign:    callsign,
		}
		err = auth.SetJwtCookie(w, tokenAuth, jwtData)
		if err != nil {
			validation.RespondError(w, "Session creation error", "", http.StatusInternalServerError)
			logger.Printf("ServeLogout: Jwt creation error: %v", err.Error())
			return
		}
		validation.RespondOk(w, AuthResponse{
			Version:     config.Version,
			IsAnonymous: jwtData.IsAnonymous,
			IsAdmin:     jwtData.IsAdmin,
			IsModerator: jwtData.IsModerator,
			Username:    jwtData.Username,
			Callsign:    jwtData.Callsign,
			Country:     country,
			Settings:    nil,
		})
	}
}

type LoginData struct {
	Username string `json:"username" validate:"required,min=3,max=20"`
	Password string `json:"password" validate:"required,min=8,max=255"`
}

func ServeLogin(
	logger *log.Logger,
	tokenAuth *jwtauth.JWTAuth,
	dbReadPool *sql.DB,
	dbWritePool *sql.DB,
	deviceIdConfig *deviceid.Config,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {

		device, err := deviceid.New(deviceIdConfig, r)
		if err != nil {
			validation.RespondError(w, "internal error", "", http.StatusInternalServerError)
			logger.Printf("ServeWsInit: deviceID error: %v", err.Error())
			return
		}

		var reqData LoginData
		if err := validation.Bind(w, r, &reqData); err != nil {
			//Error response is already set by Bind
			return
		}

		//fail if already logged
		currentJwtData, err := auth.GetJwtData(r.Context())
		if err == nil && !currentJwtData.IsAnonymous && currentJwtData.UserId != 0 {
			validation.RespondError(w, "Already logged in", "", http.StatusBadRequest)
			return
		}

		queries := db.New(dbReadPool)
		res, err := queries.GetUser(r.Context(), reqData.Username)
		if err == sql.ErrNoRows {
			validation.RespondError(w, "invalid_credentials", "", http.StatusBadRequest)
			return
		} else if err != nil {
			validation.RespondError(w, "User login failed", "", http.StatusBadRequest)
			logger.Printf("ServeLogin: query error: %v", err.Error())
			return
		}

		match, params, err := argon2id.CheckHash(reqData.Password, res.Password)
		if err != nil {
			validation.RespondError(w, "User login failed", "", http.StatusBadRequest)
			logger.Printf("ServeLogin: argon2id compare error: %v", err.Error())
			return
		}
		if !match {
			validation.RespondError(w, "invalid_credentials", "", http.StatusBadRequest)
			return
		}

		if *params != *argon2id.DefaultParams {
			hash, err := argon2id.CreateHash(reqData.Password, argon2id.DefaultParams)
			if err == nil {
				_, err = db.New(dbWritePool).UpdatePassword(r.Context(), db.UpdatePasswordParams{
					Password: hash,
					ID:       res.ID,
				})
			}
			if err != nil {
				logger.Printf("ServeLogin: password rehash failed: %v", err.Error())
			}
		}

		device.SetUniqueIdentity(res.Username)
		if res.IsBanned != 0 {
			//curse this device
			device.SetBanned()
			validation.RespondError(w, "invalid_credentials", "", http.StatusBadRequest)
			logger.Printf("ServeLogin: (%s) Logged into a banned account", device.Id)
			return
		}

		responseCountry := res.Country

		var responseSettings *Settings
		if res.Settings != "" {
			var userSettings Settings
			if err := json.Unmarshal([]byte(res.Settings), &userSettings); err != nil {
				logger.Printf("ServeLogin: json settings unmarshal failed: %v", err.Error())
			} else {
				responseSettings = &userSettings
			}
		}

		jwtData := auth.JwtData{
			UserId:      res.ID,
			IsAnonymous: false,
			IsAdmin:     false,
			IsVerified:  res.IsVerified != 0,
			IsModerator: res.IsModerator != 0,
			Username:    res.Username,
			Callsign:    res.Callsign,
		}
		err = auth.SetJwtCookie(w, tokenAuth, jwtData)
		if err != nil {
			validation.RespondError(w, "Session creation error", "", http.StatusInternalServerError)
			logger.Printf("ServeLogin: Jwt creation error: %v", err.Error())
			return
		}
		validation.RespondOk(w, AuthResponse{
			Version:     config.Version,
			IsAnonymous: jwtData.IsAnonymous,
			IsAdmin:     jwtData.IsAdmin,
			IsModerator: jwtData.IsModerator,
			Username:    jwtData.Username,
			Callsign:    jwtData.Callsign,
			Country:     responseCountry,
			Settings:    responseSettings,
		})
	}
}

type CallsignData struct {
	Callsign string `json:"callsign" validate:"required,min=3,max=20"`
}

func ServeValidateCallsign(
	logger *log.Logger,
	dbReadPool *sql.DB,
) func(w http.ResponseWriter, r *http.Request) {
	return func(w http.ResponseWriter, r *http.Request) {

		var reqData CallsignData
		if err := validation.Bind(w, r, &reqData); err != nil {
			//Error response is already set by Bind
			return
		}

		_, ok := morse.ParseCallsign(reqData.Callsign)
		if !ok {
			validation.RespondError(w, "invalid_callsign", "", http.StatusBadRequest)
			return
		}

		queries := db.New(dbReadPool)
		res, err := queries.GetCallsign(r.Context(), reqData.Callsign)

		logger.Printf("res: %v", res)
		if err == sql.ErrNoRows {
			resp := OkResponse{
				Ok: "ok",
			}
			validation.RespondOk(w, resp)
			return
		} else if err != nil {
			validation.RespondError(w, "query_failed", "", http.StatusInternalServerError)
			logger.Printf("ServeValidateCallsign: query error: %v", err.Error())
			return
		}
		validation.RespondError(w, "already_taken", "", http.StatusBadRequest)
		return
	}
}
