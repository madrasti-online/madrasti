function studentNextSession(){return courseSessions.find(c=>canJoinSession(c.id))||courseSessions[0]}
