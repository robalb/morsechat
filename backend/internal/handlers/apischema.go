//Common types that define the api schema
// important note: "required" means "not the zero value".
// A field marked "required" will reject 0 in integers, or false in booleans.

package handlers

type Keybinds struct {
	Straight      []string `json:"straight" validate:"required,min=1,max=10,dive,min=1,max=5"`
	YambicLeft    []string `json:"yambic_left" validate:"required,min=1,max=10,dive,min=1,max=5"`
	YambicRight   []string `json:"yambic_right" validate:"required,min=1,max=10,dive,min=1,max=5"`
	Transmit      []string `json:"transmit" validate:"required,min=1,max=10,dive,min=1,max=5"`
	CancelMessage []string `json:"cancel_message" validate:"required,min=1,max=10,dive,min=1,max=5"`
}
type Settings struct {
	Dialect          string   `json:"dialect" validate:"required,min=1,max=20"`
	KeyMode          string   `json:"key_mode" validate:"required,min=1,max=20"`
	WPM              int      `json:"wpm" validate:"required,gte=5,lte=50"`
	Frequency        int      `json:"key_frequency" validate:"min=200,max=1000"`
	VolumeReceiver   int      `json:"volume_receiver" validate:"gte=0,lte=100"`
	VolumeKey        int      `json:"volume_key" validate:"gte=0,lte=100"`
	SubmitDelay      int      `json:"submit_delay" validate:"required,gte=5,lte=50"`
	ShowReadable     bool     `json:"show_readable"`
	LeftIsDot        bool     `json:"left_is_dot"`
	ExplainProsigns  *bool    `json:"explain_prosigns,omitempty"`
	TransmitProsigns *bool    `json:"transmit_prosigns,omitempty"`
	Uppercase        bool     `json:"uppercase"`
	Keybinds         Keybinds `json:"keybinds" validate:"required"`
}

// response object used by both login, register, and sess_init
type AuthResponse struct {
	IsAnonymous bool      `json:"is_anonymous"`
	IsAdmin     bool      `json:"is_admin"`
	IsModerator bool      `json:"is_moderator"`
	Username    string    `json:"username"`
	Callsign    string    `json:"callsign"`
	Country     string    `json:"country"`
	Settings    *Settings `json:"settings"`
	Version     string    `json:"version"`
}

type OkResponse struct {
	Ok string `json:"ok"`
}

type ModerationUserResponse struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	Callsign    string `json:"callsign"`
	Country     string `json:"country"`
	IsVerified  bool   `json:"is_verified"`
	IsModerator bool   `json:"is_moderator"`
}

type ModerationAnonUserResponse struct {
	ID          int64  `json:"id"`
	LastSession string `json:"last_session"`
}

type ModerationBanActionResponse struct {
	ID                int64  `json:"id"`
	ModeratorID       int64  `json:"moderator_id"`
	ModeratorUsername string `json:"moderator_username"`
	EventTimestamp    int64  `json:"event_timestamp"`
	BaduserID         int64  `json:"baduser_id"`
	BaduserUsername   string `json:"baduser_username"`
	BaduserSession    string `json:"baduser_session"`
	ModeratorNotes    string `json:"moderator_notes"`
	Reason            string `json:"reason"`
	IsBanRevert       bool   `json:"is_ban_revert"`
}

type ModerationReportActionResponse struct {
	ID                   int64  `json:"id"`
	ReporterUserID       int64  `json:"reporter_user_id"`
	ReporterUsername     string `json:"reporter_username"`
	ReporterSession      string `json:"reporter_session"`
	EventTimestamp       int64  `json:"event_timestamp"`
	BaduserID            int64  `json:"baduser_id"`
	BaduserUsername      string `json:"baduser_username"`
	BaduserSession       string `json:"baduser_session"`
	Reason               string `json:"reason"`
	BadmessageTranscript string `json:"badmessage_transcript"`
	BadmessageTimestamp  int64  `json:"badmessage_timestamp"`
}

type ModerationListResponse struct {
	Users      []ModerationUserResponse         `json:"users"`
	BanActions []ModerationBanActionResponse    `json:"ban_actions"`
	Reports    []ModerationReportActionResponse `json:"report_actions"`
	AnonUsers  []ModerationAnonUserResponse     `json:"anon_users"`
}
